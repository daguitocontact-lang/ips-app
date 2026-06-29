import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

/**
 * Object storage on S3. Files never touch the API's local disk — they stream
 * to S3 and clients fetch them via short-lived presigned URLs.
 *
 * Works with AWS S3 (set region + creds) or any S3-compatible endpoint such as
 * MinIO (set S3_ENDPOINT + S3_FORCE_PATH_STYLE=true) for local development.
 */
export class StorageService {
  /** Operational client (server→S3, e.g. the internal MinIO hostname). */
  private client: S3Client
  /**
   * Presign-only client. In Docker the API talks to MinIO at `minio:9000`, but
   * the browser must reach it at a host-reachable URL (`localhost:9000`), so
   * presigned URLs are signed against S3_PUBLIC_ENDPOINT.
   */
  private presignClient: S3Client
  private bucket: string

  constructor() {
    this.bucket = process.env.S3_BUCKET ?? 'ips-documents'

    const common = {
      region: process.env.S3_REGION ?? 'us-east-1',
      forcePathStyle:
        process.env.S3_FORCE_PATH_STYLE === 'true' || Boolean(process.env.S3_ENDPOINT),
      credentials: process.env.S3_ACCESS_KEY_ID
        ? {
            accessKeyId: process.env.S3_ACCESS_KEY_ID,
            secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? '',
          }
        : undefined,
    }

    this.client = new S3Client({ ...common, endpoint: process.env.S3_ENDPOINT || undefined })

    const publicEndpoint =
      process.env.S3_PUBLIC_ENDPOINT || process.env.S3_ENDPOINT || undefined
    this.presignClient = new S3Client({ ...common, endpoint: publicEndpoint })
  }

  async upload(key: string, body: Uint8Array, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    )
  }

  /** Short-lived presigned GET URL (default 5 min) for the client to download. */
  async getDownloadUrl(key: string, expiresIn = 300): Promise<string> {
    return getSignedUrl(this.presignClient, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn,
    })
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }))
  }
}
