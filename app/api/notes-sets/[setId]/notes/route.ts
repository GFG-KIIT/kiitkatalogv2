import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import { Note } from '@/models';
import {
  serverErrorResponse,
  isValidObjectId,
  invalidIdResponse,
} from '@/lib/api-utils';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ setId: string }> }
) {
  try {
    const { setId } = await params;

    if (!isValidObjectId(setId)) {
      return invalidIdResponse('setId');
    }

    await dbConnect();

    // Fetch active and approved notes for the set
    const notes = await Note.find({ 
      notes_set_id: setId,
      is_active: true,
      status: 'approved'
    })
      .populate('uploaded_by', 'name')
      .sort({ upvote_count: -1 })
      .lean();

    return NextResponse.json({ success: true, data: notes });
  } catch (error: any) {
    return serverErrorResponse('fetch notes for set', error);
  }
}
