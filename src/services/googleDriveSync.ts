/**
 * Google Drive Sync Service
 * Handles authentication and file operations with Google Drive API
 */

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
const GOOGLE_API_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SYNC_FOLDER_NAME = 'Lumine Mobile';
const SYNC_METADATA_FILE = 'lumine_metadata.json';

interface SyncMetadata {
  version: number;
  lastSync: number;
  books: Array<{
    id: string;
    title: string;
    author: string;
    progress: number;
    currentPage?: number;
    currentCfi?: string;
    currentChapter?: string;
    lastReadAt?: number;
  }>;
}

class GoogleDriveSync {
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private folderId: string | null = null;

  constructor() {
    this.loadTokens();
  }

  private loadTokens() {
    try {
      this.accessToken = localStorage.getItem('google_drive_access_token');
      this.refreshToken = localStorage.getItem('google_drive_refresh_token');
      this.folderId = localStorage.getItem('google_drive_folder_id');
    } catch (err) {
      console.error('Failed to load Google Drive tokens:', err);
    }
  }

  private saveTokens(accessToken: string, refreshToken?: string, folderId?: string) {
    try {
      localStorage.setItem('google_drive_access_token', accessToken);
      if (refreshToken) {
        localStorage.setItem('google_drive_refresh_token', refreshToken);
      }
      if (folderId) {
        localStorage.setItem('google_drive_folder_id', folderId);
      }
      this.accessToken = accessToken;
      if (refreshToken) this.refreshToken = refreshToken;
      if (folderId) this.folderId = folderId;
    } catch (err) {
      console.error('Failed to save Google Drive tokens:', err);
    }
  }

  private clearTokens() {
    try {
      localStorage.removeItem('google_drive_access_token');
      localStorage.removeItem('google_drive_refresh_token');
      localStorage.removeItem('google_drive_folder_id');
      this.accessToken = null;
      this.refreshToken = null;
      this.folderId = null;
    } catch (err) {
      console.error('Failed to clear Google Drive tokens:', err);
    }
  }

  /**
   * Authenticate with Google Drive using OAuth2
   */
  async authenticate(): Promise<boolean> {
    if (!GOOGLE_CLIENT_ID) {
      throw new Error('Google Client ID not configured');
    }

    return new Promise((resolve, reject) => {
      const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?` +
        `client_id=${encodeURIComponent(GOOGLE_CLIENT_ID)}&` +
        `redirect_uri=${encodeURIComponent(window.location.origin + '/auth/google/callback')}&` +
        `response_type=code&` +
        `scope=${encodeURIComponent(GOOGLE_API_SCOPE)}&` +
        `access_type=offline&` +
        `prompt=consent`;

      // Open popup for OAuth
      const width = 500;
      const height = 600;
      const left = (window.screen.width - width) / 2;
      const top = (window.screen.height - height) / 2;

      const popup = window.open(
        authUrl,
        'Google Drive Auth',
        `width=${width},height=${height},left=${left},top=${top}`
      );

      if (!popup) {
        reject(new Error('Popup blocked'));
        return;
      }

      // Listen for postMessage from popup callback page
      const messageHandler = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;

        if (event.data.type === 'GOOGLE_DRIVE_AUTH_CODE') {
          clearInterval(checkInterval);
          window.removeEventListener('message', messageHandler);
          popup.close();
          this.exchangeCodeForToken(event.data.code)
            .then(() => resolve(true))
            .catch(reject);
        } else if (event.data.type === 'GOOGLE_DRIVE_AUTH_ERROR') {
          clearInterval(checkInterval);
          window.removeEventListener('message', messageHandler);
          popup.close();
          reject(new Error(event.data.error));
        }
      };

      window.addEventListener('message', messageHandler);

      // Fallback: check popup URL (may not work due to CORS)
      const checkInterval = setInterval(() => {
        try {
          if (popup.closed) {
            clearInterval(checkInterval);
            window.removeEventListener('message', messageHandler);
            reject(new Error('Authentication cancelled'));
            return;
          }
        } catch (err) {
          // Cross-origin error - popup hasn't redirected yet
        }
      }, 500);
    });
  }

  /**
   * Exchange authorization code for access token
   * Note: In production, this should be done server-side for security
   */
  private async exchangeCodeForToken(code: string): Promise<void> {
    // For client-side only, we'll use a simplified approach
    // In production, this should call your backend API
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        code,
        grant_type: 'authorization_code',
        redirect_uri: window.location.origin + '/auth/google/callback',
      }),
    });

    if (!response.ok) {
      throw new Error('Failed to exchange code for token');
    }

    const data = await response.json();
    this.saveTokens(data.access_token, data.refresh_token);
  }

  /**
   * Refresh access token using refresh token
   */
  private async refreshAccessToken(): Promise<void> {
    if (!this.refreshToken) {
      throw new Error('No refresh token available');
    }

    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        refresh_token: this.refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    if (!response.ok) {
      throw new Error('Failed to refresh access token');
    }

    const data = await response.json();
    this.saveTokens(data.access_token, this.refreshToken);
  }

  /**
   * Get or create sync folder in Google Drive
   */
  private async getOrCreateSyncFolder(): Promise<string> {
    if (this.folderId) {
      return this.folderId;
    }

    // Check if folder exists
    const listResponse = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=name='${SYNC_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
      {
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
        },
      }
    );

    if (listResponse.ok) {
      const data = await listResponse.json();
      if (data.files && data.files.length > 0) {
        this.folderId = data.files[0].id;
        localStorage.setItem('google_drive_folder_id', this.folderId);
        return this.folderId;
      }
    }

    // Create folder if it doesn't exist
    const createResponse = await fetch('https://www.googleapis.com/drive/v3/files', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: SYNC_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    });

    if (!createResponse.ok) {
      throw new Error('Failed to create sync folder');
    }

    const folderData = await createResponse.json();
    this.folderId = folderData.id;
    localStorage.setItem('google_drive_folder_id', this.folderId);
    return this.folderId;
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    return !!this.accessToken;
  }

  /**
   * Disconnect from Google Drive
   */
  disconnect(): void {
    this.clearTokens();
  }

  /**
   * Upload book file to Google Drive
   */
  async uploadBookFile(bookId: string, fileBlob: Blob, fileName: string): Promise<string> {
    if (!this.accessToken) {
      throw new Error('Not authenticated');
    }

    try {
      const folderId = await this.getOrCreateSyncFolder();

      // Check if file already exists
      const listResponse = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=name='${fileName}' and '${folderId}' in parents and trashed=false`,
        {
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
          },
        }
      );

      let fileId: string | undefined;
      if (listResponse.ok) {
        const data = await listResponse.json();
        if (data.files && data.files.length > 0) {
          fileId = data.files[0].id;
        }
      }

      // Upload file
      const formData = new FormData();
      formData.append('metadata', JSON.stringify({
        name: fileName,
        parents: [folderId],
      }));
      formData.append('file', fileBlob);

      const uploadResponse = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files${fileId ? `/${fileId}` : ''}?uploadType=multipart${fileId ? '&addParents=' + folderId : ''}`,
        {
          method: fileId ? 'PATCH' : 'POST',
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
          },
          body: formData,
        }
      );

      if (!uploadResponse.ok) {
        const error = await uploadResponse.text();
        throw new Error(`Failed to upload file: ${error}`);
      }

      const uploadData = await uploadResponse.json();
      return uploadData.id;
    } catch (err: any) {
      if (err.message?.includes('401') || err.message?.includes('Invalid Credentials')) {
        // Try refreshing token
        await this.refreshAccessToken();
        return this.uploadBookFile(bookId, fileBlob, fileName);
      }
      throw err;
    }
  }

  /**
   * Upload sync metadata (reading progress)
   */
  async uploadMetadata(metadata: SyncMetadata): Promise<void> {
    if (!this.accessToken) {
      throw new Error('Not authenticated');
    }

    try {
      const folderId = await this.getOrCreateSyncFolder();

      // Check if metadata file exists
      const listResponse = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=name='${SYNC_METADATA_FILE}' and '${folderId}' in parents and trashed=false`,
        {
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
          },
        }
      );

      let fileId: string | undefined;
      if (listResponse.ok) {
        const data = await listResponse.json();
        if (data.files && data.files.length > 0) {
          fileId = data.files[0].id;
        }
      }

      const metadataBlob = new Blob([JSON.stringify(metadata, null, 2)], {
        type: 'application/json',
      });

      const formData = new FormData();
      formData.append('metadata', JSON.stringify({
        name: SYNC_METADATA_FILE,
        parents: fileId ? undefined : [folderId],
      }));
      formData.append('file', metadataBlob);

      const uploadResponse = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files${fileId ? `/${fileId}` : ''}?uploadType=multipart`,
        {
          method: fileId ? 'PATCH' : 'POST',
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
          },
          body: formData,
        }
      );

      if (!uploadResponse.ok) {
        throw new Error('Failed to upload metadata');
      }
    } catch (err: any) {
      if (err.message?.includes('401') || err.message?.includes('Invalid Credentials')) {
        await this.refreshAccessToken();
        return this.uploadMetadata(metadata);
      }
      throw err;
    }
  }

  /**
   * Download sync metadata
   */
  async downloadMetadata(): Promise<SyncMetadata | null> {
    if (!this.accessToken) {
      throw new Error('Not authenticated');
    }

    try {
      const folderId = await this.getOrCreateSyncFolder();

      const listResponse = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=name='${SYNC_METADATA_FILE}' and '${folderId}' in parents and trashed=false`,
        {
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
          },
        }
      );

      if (!listResponse.ok) {
        return null;
      }

      const data = await listResponse.json();
      if (!data.files || data.files.length === 0) {
        return null;
      }

      const fileId = data.files[0].id;
      const downloadResponse = await fetch(
        `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
        {
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
          },
        }
      );

      if (!downloadResponse.ok) {
        return null;
      }

      const metadata = await downloadResponse.json();
      return metadata;
    } catch (err: any) {
      if (err.message?.includes('401') || err.message?.includes('Invalid Credentials')) {
        await this.refreshAccessToken();
        return this.downloadMetadata();
      }
      return null;
    }
  }
}

export const googleDriveSync = new GoogleDriveSync();
