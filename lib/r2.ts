import { S3Client, GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { cacheLife } from 'next/cache';

const accountId = process.env.R2_ACCOUNT_ID;
const accessKeyId = process.env.R2_ACCESS_KEY_ID;
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

if (!accountId || !accessKeyId || !secretAccessKey) {
    console.warn("R2 credentials are not fully configured in environment variables.");
}

export const r2Client = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
        accessKeyId: accessKeyId || '',
        secretAccessKey: secretAccessKey || '',
    },
});



/**
 * Generates a read-only presigned URL for an R2 object.
 * @param key - The R2 storage key (e.g., "papers/CS20002_midsem.pdf")
 * @returns A promise that resolves to the presigned URL string
 */
export async function generateR2ReadUrl(key: string): Promise<string> {
    'use cache';
    cacheLife('r2ReadURL');
    const command = new GetObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME!,
        Key: key,
    });

    return getSignedUrl(r2Client, command, { expiresIn: parseInt(process.env.R2_READ_URL_TTL || "18000", 10) });
}

/**
 * Fetches the ContentLength (bytes) of an R2 object via HEAD, without downloading it.
 * @param key - The R2 storage key
 * @returns The object size in bytes, or null if the object has no reported ContentLength
 */
export async function getR2ObjectSize(key: string): Promise<number | null> {
    const command = new HeadObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME!,
        Key: key,
    });

    const result = await r2Client.send(command);
    return result.ContentLength ?? null;
}
