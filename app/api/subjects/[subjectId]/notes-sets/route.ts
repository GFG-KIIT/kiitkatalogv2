import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import { NotesSet } from '@/models';
import {
  serverErrorResponse,
  isValidObjectId,
  invalidIdResponse,
} from '@/lib/api-utils';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ subjectId: string }> }
) {
  try {
    const { subjectId } = await params;

    if (!isValidObjectId(subjectId)) {
      return invalidIdResponse('subjectId');
    }

    await dbConnect();

    const sets = await NotesSet.find({ subject_id: subjectId })
      .sort({ createdAt: -1 })
      .lean();

    const result = sets.map((s) => ({
      _id: s._id,
      subject_id: s.subject_id,
      display_name: s.display_name,
      content_types: s.content_types ?? [],
      notes: s.notes ?? [],
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    }));

    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    return serverErrorResponse('fetch notes sets for subject', error);
  }
}
