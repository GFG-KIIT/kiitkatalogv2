import {
  ApiResponse,
  ApiSemester,
  ApiPaper,
  ApiQuestion,
  ApiNote,
  ApiNotesSet,
  ApiSemesterSubjectSummary,
} from "@/lib/types/types";
import type { ISemesterDoc } from "@/lib/types/semesters";
import type { IPaperRecord } from "@/lib/types/papers";
import type { INote, NoteFileType, INotesSetClient } from "@/lib/types/notes";
import type { IQuestion, ISolution } from "@/lib/types/questions";
import type { ISubjectCard } from "@/lib/types/subjects";

async function getData<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const json = (await res.json()) as ApiResponse<T>;

  if (!res.ok || !json.success || json.data === undefined) {
    throw new Error(json.message ?? `Request failed: ${url}`);
  }

  return json.data;
}

function asId(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "_id" in value) {
    return String((value as { _id: unknown })._id);
  }
  return String(value ?? "");
}

function formatYearRange(minYear: number | null, maxYear: number | null): string {
  if (minYear === null || maxYear === null) return "—";
  return minYear === maxYear ? String(minYear) : `${minYear}–${maxYear}`;
}

function uploadedAt(date?: string): string {
  if (!date) return "—";
  return new Date(date).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function toSemester(semester: ApiSemester): ISemesterDoc {
  return {
    _id: asId(semester._id),
    semester_number: semester.semester_number,
    branch: semester.branch,
    school: semester.school,
    is_active: semester.is_active,
    label: `S${semester.semester_number}`,
    subjectCount: semester.subject_ids?.length ?? 0,
    paperCount: 0,
  };
}

function toPaper(paper: ApiPaper): IPaperRecord {
  return {
    id: asId(paper._id),
    subjectId: asId(paper.subject_id),
    year: paper.year,
    examType: paper.exam_type,
    r2StorageKey: paper.r2StorageKey,
    displayName: paper.display_name,
    fileUrl: paper.original_file_url || "#",
    fileSizeMb: 0,
    questionCount: paper.question_ids?.length ?? 0,
    parseStatus: paper.parse_status,
    uploadedAt: uploadedAt(paper.createdAt),
  };
}

function toQuestion(question: ApiQuestion, paper: ApiPaper): IQuestion {
  return {
    id: asId(question._id),
    number: question.question_number,
    body: question.body_md,
    topics: question.topics ?? [],
    marks: question.marks,
    year: paper.year,
    examType: paper.exam_type,
    upvotes: 0,
    hasSolution: Boolean(question.solution_id),
  };
}

function toNote(note: ApiNote): INote {
  const fileType: NoteFileType =
    note.content_type === "student-handwritten"
      ? "HANDWRITTEN"
      : note.file_type === "ppt" || note.file_type === "pptx"
      ? "PPT"
      : "PDF";

  return {
    id: asId(note._id),
    title: note.title,
    description: note.chapter || note.content_type,
    fileType,
    fileUrl: note.file_url || note.drive_view_url || "#",
    r2StorageKey: (note as any).r2StorageKey || "",
    subjectId: asId(note.subject_id),
    uploader: note.uploaded_by ? ((note.uploaded_by as any).name || asId(note.uploaded_by)) : "Contributor",
    uploaderEmail: "",
    uploadedAt: uploadedAt(note.createdAt),
    upvotes: note.upvote_count ?? 0,
    isChapterWise: Boolean(note.chapter),
    tags: [note.chapter, note.content_type].filter(Boolean) as string[],
  };
}

function toNotesSet(set: ApiNotesSet): INotesSetClient {
  return {
    id: asId(set._id),
    subjectId: asId(set.subject_id),
    displayName: set.display_name,
    contentTypes: set.content_types ?? [],
    noteCount: (set.notes as any[])?.length ?? 0,
    createdAt: set.createdAt ?? "",
    updatedAt: set.updatedAt ?? "",
  };
}

export async function fetchSemesters(): Promise<ISemesterDoc[]> {
  const semesters = await getData<ApiSemester[]>("/api/semesters");
//   console.log(semesters);
  return semesters.map(toSemester);
}

export async function fetchSubjectsForSemester(
  semesterId: string
): Promise<ISubjectCard[]> {
  const subjects = await getData<ApiSemesterSubjectSummary[]>(
    `/api/semesters/${semesterId}/subjects`
  );

//   console.log(subjects);
  return subjects.map((subject) => ({
    id: asId(subject.subjectId),
    code: subject.adminName,
    name: subject.name,
    papers: subject.paperCount,
    years: formatYearRange(subject.minYear, subject.maxYear),
    examTypes: subject.examTypes,
  }));
}

export async function fetchPapers(subjectId: string): Promise<IPaperRecord[]> {
  const papers = await getData<ApiPaper[]>(`/api/subjects/${subjectId}/papers`);
  return papers.map(toPaper);
}

export async function fetchPaper(paperId: string): Promise<{
  paper: IPaperRecord;
  questions: IQuestion[];
  solutions: Record<string, ISolution>;
}> {
  const paper = await getData<ApiPaper>(`/api/papers/${paperId}`);
  const questions = (paper.question_ids ?? []).map((question) =>
    toQuestion(question, paper)
  );

  return {
    paper: toPaper(paper),
    questions,
    solutions: {},
  };
}

export async function fetchSubjectQuestions(
  subjectId: string
): Promise<IQuestion[]> {
  const papers = await getData<ApiPaper[]>(`/api/subjects/${subjectId}/papers`);
  const detailed = await Promise.all(
    papers.map((paper) => getData<ApiPaper>(`/api/papers/${asId(paper._id)}`))
  );

  return detailed.flatMap((paper) =>
    (paper.question_ids ?? []).map((question) => toQuestion(question, paper))
  );
}

export async function fetchNotes(subjectId: string): Promise<INote[]> {
  const notes = await getData<ApiNote[]>(
    `/api/subjects/${subjectId}/materials`
  );
  return notes.map(toNote);
}

export async function fetchNotesSets(subjectId: string): Promise<INotesSetClient[]> {
  const sets = await getData<ApiNotesSet[]>(`/api/subjects/${subjectId}/notes-sets`);
  return sets.map(toNotesSet);
}

export async function fetchNotesForSet(setId: string): Promise<INote[]> {
  const notes = await getData<ApiNote[]>(`/api/notes-sets/${setId}/notes`);
  return notes.map(toNote);
}

export async function fetchNote(noteId: string): Promise<INote> {
  const note = await getData<ApiNote>(`/api/notes/${noteId}`);
  return toNote(note);
}
