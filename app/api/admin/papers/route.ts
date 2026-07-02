import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminAuth } from '@/lib/auth';
import dbConnect from '@/lib/mongodb';
import { Paper, Subject } from '@/models';

type ParseStatus = 'pending' | 'processing' | 'done' | 'failed' | 'needs_review';
type PipelineStatus = 'COMPLETED' | 'PROCESSING' | 'FAILED' | 'PENDING';

function toPipelineStatus(s: ParseStatus): PipelineStatus {
    switch (s) {
        case 'done':         return 'COMPLETED';
        case 'processing':   return 'PROCESSING';
        case 'failed':       return 'FAILED';
        case 'needs_review': return 'FAILED';
        case 'pending':      return 'PENDING';
    }
}

export async function GET(request: NextRequest) {
    try {
        const { error } = await verifyAdminAuth(request);
        if (error) return error;

        await dbConnect()

        const papers = await Paper.find()
            .populate('subject_id', 'admin_name display_name')
            .sort({ createdAt: -1 })
            .lean()

        // Transform raw Paper documents into IPipelineItem shape
        const data = papers.map((p: any) => ({
            paperId:      String(p._id),
            displayName:  p.display_name,
            subject:      (p.subject_id as any)?.display_name ?? '',
            questions:    0,           // not yet tracked in Paper — placeholder
            processedAt:  p.createdAt?.toISOString?.() ?? String(p.createdAt ?? ''),
            status:       toPipelineStatus(p.parse_status ?? 'pending'),
        }));

        return NextResponse.json({ success: true, data })
    } catch (error) {
        return NextResponse.json(
            { success: false, message: 'Failed to fetch papers' },
            { status: 500 }
        )
    }
}

export async function POST(request: NextRequest) {
    try {
        const { error } = await verifyAdminAuth(request);
        if (error) return error;

        // Connect to database
        await dbConnect();

        const body = await request.json();
        const { subjectId, year, paperType, exam_type, r2StorageKey } = body;
        const examType = paperType || exam_type;

        // Validate required fields
        if (!subjectId || year === undefined || !examType || !r2StorageKey) {
            return NextResponse.json(
                {
                    error: 'Missing required fields: subjectId, year, exam_type/paperType, r2StorageKey',
                },
                { status: 400 }
            );
        }

        // Verify that the subject exists
        const subject = await Subject.findById(subjectId);
        if (!subject) {
            return NextResponse.json(
                { error: 'Subject not found' },
                { status: 404 }
            );
        }

        // Determine the number for the new paper
        const existingCount = await Paper.countDocuments({
            subject_id: subjectId,
            year,
            exam_type: examType,
        });
        const number = existingCount + 1;

        // Generate Display Name: "Year Type Number Name.pdf"
        const formattedType = examType.charAt(0).toUpperCase() + examType.slice(1);
        const display_name = `${year} ${formattedType} ${number} ${subject.display_name}.pdf`;

        // Create new paper record with only the storage key
        const paper = new Paper({
            subject_id: subjectId,
            year,
            exam_type: examType,
            display_name,
            r2StorageKey,
            original_file_url: '',
            parse_status: 'pending',
            parse_error: '',
            parse_attempts: 0,
        });

        await paper.save();

        // TODO: Trigger async OCR/AI processing job here
        // This would typically queue the job in a background task runner
        // Example: await queuePaperProcessingJob(paper._id, r2StorageKey);

        return NextResponse.json(
            {
                success: true,
                message: 'Paper uploaded successfully',
                paper: {
                    _id: paper._id,
                    subjectId: paper.subject_id,
                    year: paper.year,
                    exam_type: paper.exam_type,
                    display_name: paper.display_name,
                    r2StorageKey: paper.r2StorageKey,
                    parse_status: paper.parse_status,
                    createdAt: paper.createdAt,
                },
            },
            { status: 201 }
        );
    } catch (error: any) {
        console.error('Error creating paper:', error);

        // Duplicate paper error
        if (error.code === 11000) {
            return NextResponse.json(
                {
                    error:
                        'Paper already exists for this subject, year, and exam type',
                },
                { status: 409 }
            );
        }

        return NextResponse.json(
            { error: 'Failed to create paper record' },
            { status: 500 }
        );
    }
}
