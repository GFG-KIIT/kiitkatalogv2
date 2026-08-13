import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import { Note } from '@/models';
import {
  serverErrorResponse,
  isValidObjectId,
  invalidIdResponse,
  notFoundResponse,
} from '@/lib/api-utils';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ noteId: string }> }
) {
  try {
    const { noteId } = await params;

    if (!isValidObjectId(noteId)) {
      return invalidIdResponse('noteId');
    }

    await dbConnect();

    const note = await Note.findById(noteId).populate('uploaded_by', 'name').lean();

    if (!note) {
      return notFoundResponse('Note');
    }

    return NextResponse.json({ success: true, data: note });
  } catch (error: any) {
    return serverErrorResponse('fetch note details', error);
  }
}
