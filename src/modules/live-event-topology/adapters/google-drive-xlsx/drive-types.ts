export interface DriveFileMetadata {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  modifiedTime: string;
  version: string;
  md5Checksum?: string;
}

export interface DriveClient {
  getMetadata(fileId: string): Promise<DriveFileMetadata>;
  downloadXlsx(fileId: string, maxBytes: number): Promise<Uint8Array>;
}
