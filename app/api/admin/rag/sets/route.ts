import { NextRequest } from 'next/server';
import { verifyAdminAuth } from '@/lib/auth';
import dbConnect from '@/lib/mongodb';
import { NotesSet, Note, Semester } from '@/models';
import { RAG_RETRY_CAP } from '@/lib/rag-constants';
import { ragOk, ragError } from '../_shared';

// ── Types ─────────────────────────────────────────────────────────────────────

type RagStatus = 'unmarked' | 'pending' | 'done';
const VALID_RAG_STATUSES = new Set<RagStatus>(['unmarked', 'pending', 'done']);

// ============================================================
// GET /api/admin/rag/sets
// Lists NotesSets with a derived RAG aggregate over their child
// notes (per-status counts + summed file_size_bytes, plus a count
// of notes with unknown size), and the subject/semester(s) each
// set belongs to.
//
// Eligibility gates the bucket: a note with status !== 'approved' or
// is_active !== true is counted under `ineligible`, never under
// unmarked/pending/done — regardless of its rag_processing_status.
// `unmarked` therefore only counts notes that would actually succeed
// if marked right now.
//
// Semester is M:N via Semester.subject_ids (NotesSet has no
// semester_id of its own) — a subject can appear in more than one
// semester (e.g. shared across branches), so `semesters` is an array.
//
// Query params (optional):
//   status  — 'unmarked' | 'pending' | 'done'
//             keep only sets with at least one note in this status
//   search  — case-insensitive substring match against subject
//             admin_name/display_name or the set's display_name
//
// No pagination — matches the existing admin convention of
// fetching the full collection (see GET /api/admin/notes-sets).
// ============================================================

export async function GET(request: NextRequest) {
  try {
    const { error } = await verifyAdminAuth(request);
    if (error) return error;

    const { searchParams } = new URL(request.url);
    const statusFilter = searchParams.get('status');
    const search = searchParams.get('search')?.trim().toLowerCase() ?? '';

    if (statusFilter && !VALID_RAG_STATUSES.has(statusFilter as RagStatus)) {
      return ragError("status must be one of 'unmarked', 'pending', 'done'");
    }

    await dbConnect();

    // ── Fetch all sets with subject populated ────────────────────────────────
    const sets = await NotesSet.find()
      .populate('subject_id', 'admin_name display_name')
      .sort({ updatedAt: -1 })
      .lean();

    // ── One aggregation pass over Note, grouped by parent set ────────────────
    // Eligibility (status === 'approved' && is_active === true) gates the
    // bucket FIRST — an ineligible note is never folded into unmarked/
    // pending/done regardless of what its rag_processing_status says (e.g.
    // a note marked 'pending' that was later rejected or deactivated).
    // 'unmarked' therefore only ever counts notes that would actually
    // succeed if marked right now. Keep this eligibility expression in
    // sync with the JS predicate in sets/[id]/notes/route.ts.
    const ragAgg = await Note.aggregate([
      {
        $addFields: {
          _rag_eligible: { $and: [{ $eq: ['$status', 'approved'] }, { $eq: ['$is_active', true] }] },
        },
      },
      {
        $group: {
          _id: '$notes_set_id',
          unmarked_count: {
            $sum: { $cond: [{ $and: ['$_rag_eligible', { $eq: ['$rag_processing_status', 'unmarked'] }] }, 1, 0] },
          },
          unmarked_bytes: {
            $sum: {
              $cond: [
                { $and: ['$_rag_eligible', { $eq: ['$rag_processing_status', 'unmarked'] }] },
                { $ifNull: ['$file_size_bytes', 0] },
                0,
              ],
            },
          },
          pending_count: {
            $sum: { $cond: [{ $and: ['$_rag_eligible', { $eq: ['$rag_processing_status', 'pending'] }] }, 1, 0] },
          },
          pending_bytes: {
            $sum: {
              $cond: [
                { $and: ['$_rag_eligible', { $eq: ['$rag_processing_status', 'pending'] }] },
                { $ifNull: ['$file_size_bytes', 0] },
                0,
              ],
            },
          },
          done_count: {
            $sum: { $cond: [{ $and: ['$_rag_eligible', { $eq: ['$rag_processing_status', 'done'] }] }, 1, 0] },
          },
          done_bytes: {
            $sum: {
              $cond: [
                { $and: ['$_rag_eligible', { $eq: ['$rag_processing_status', 'done'] }] },
                { $ifNull: ['$file_size_bytes', 0] },
                0,
              ],
            },
          },
          ineligible_count: { $sum: { $cond: ['$_rag_eligible', 0, 1] } },
          ineligible_bytes: { $sum: { $cond: ['$_rag_eligible', 0, { $ifNull: ['$file_size_bytes', 0] }] } },
          null_size_count: { $sum: { $cond: [{ $eq: ['$file_size_bytes', null] }, 1, 0] } },
          needs_attention_count: {
            $sum: {
              $cond: [
                { $and: [{ $eq: ['$rag_processing_status', 'pending'] }, { $gte: ['$rag_attempts', RAG_RETRY_CAP] }] },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);

    const ragBySetId = new Map(ragAgg.map((r) => [r._id.toString(), r]));

    // ── One batch lookup for all semesters touching these subjects ───────────
    const subjectIds = [
      ...new Set(
        sets
          .map((s) => (s.subject_id as any)?._id?.toString())
          .filter((id): id is string => Boolean(id))
      ),
    ];

    const semesters = subjectIds.length
      ? await Semester.find({ subject_ids: { $in: subjectIds }, is_active: true })
          .select('semester_number branch school subject_ids')
          .lean()
      : [];

    const semestersBySubjectId = new Map<string, Array<{ id: string; semester_number: number; branch: string; school: string }>>();
    for (const sem of semesters) {
      for (const subId of sem.subject_ids ?? []) {
        const key = subId.toString();
        const entry = { id: sem._id.toString(), semester_number: sem.semester_number, branch: sem.branch, school: sem.school };
        if (!semestersBySubjectId.has(key)) semestersBySubjectId.set(key, []);
        semestersBySubjectId.get(key)!.push(entry);
      }
    }

    // ── Combine + shape ───────────────────────────────────────────────────────
    let result = sets.map((s) => {
      const subject = s.subject_id as any;
      const subjectId = subject?._id?.toString();
      const agg = ragBySetId.get(s._id.toString());

      return {
        id: s._id,
        subject_id: subjectId ?? null,
        subject_admin_name: subject?.admin_name ?? null,
        subject_display_name: subject?.display_name ?? null,
        semesters: subjectId ? semestersBySubjectId.get(subjectId) ?? [] : [],
        display_name: s.display_name,
        note_count: s.notes?.length ?? 0,
        rag: {
          unmarked: { count: agg?.unmarked_count ?? 0, bytes: agg?.unmarked_bytes ?? 0 },
          pending: { count: agg?.pending_count ?? 0, bytes: agg?.pending_bytes ?? 0 },
          done: { count: agg?.done_count ?? 0, bytes: agg?.done_bytes ?? 0 },
          ineligible: { count: agg?.ineligible_count ?? 0, totalBytes: agg?.ineligible_bytes ?? 0 },
          null_size_count: agg?.null_size_count ?? 0,
          needs_attention_count: agg?.needs_attention_count ?? 0,
        },
        updatedAt: s.updatedAt,
      };
    });

    // ── Filters (in-memory — small collection, no pagination) ────────────────
    if (statusFilter) {
      result = result.filter((s) => s.rag[statusFilter as RagStatus].count > 0);
    }

    if (search) {
      result = result.filter(
        (s) =>
          s.display_name.toLowerCase().includes(search) ||
          (s.subject_admin_name ?? '').toLowerCase().includes(search) ||
          (s.subject_display_name ?? '').toLowerCase().includes(search)
      );
    }

    return ragOk(result);
  } catch (error: any) {
    console.error('Error fetching RAG sets:', error);
    return ragError('Failed to fetch RAG sets', 500);
  }
}
