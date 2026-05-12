/**
 * Dropbox Sync Service
 * Handles authentication and file operations with Dropbox API
 */

const DROPBOX_APP_KEY = import.meta.env.VITE_DROPBOX_APP_KEY || '';
const SYNC_FOLDER_PATH = '/Lumine Mobile';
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

class DropboxSync {
  private accessToken: string | null = null;

  constructor() {
    this.loadToken();
  }

  private loadToken() {
    try {
      this.accessToken = localStorage.getItem('dropbox_access_token');
    } catch (err) {
      console.error('Failed to load Dropbox token:', err);
    }
  }

  private saveToken(accessToken: string) {
    try {
      localStorage.setItem('dropbox_access_token', accessToken);
      this.accessToken = accessToken;
    } catch (err) {
      console.error('Failed to save Dropbox token:', err);
    }
  }

  private clearToken() {
    try {
      localStorage.removeItem('dropbox_access_token');
      this.accessToken = null;
    } catch (err) {
      console.error('Failed to clear Dropbox token:', err);
    }
  }

  /**
   * Authenticate with Dropbox using OAuth2
   */
  async authenticate(): Promise<boolean> {
    if (!DROPBOX_APP_KEY) {
      throw new Error('Dropbox App Key not configured');
    }

    return new Promise((resolve, reject) => {
      const authUrl = `https://www.dropbox.com/oauth2/authorize?` +
        `client_id=${encodeURIComponent(DROPBOX_APP_KEY)}&` +
        `redirect_uri=${encodeURIComponent(window.location.origin + '/auth/dropbox/callback')}&` +
        `response_type=token&` +
        `token_access_type=offline`;

      // Open popup for OAuth
      const width = 500;
      const height = 600;
      const left = (window.screen.width - width) / 2;
      const top = (window.screen.height - height) / 2;

      const popup = window.open(
        authUrl,
        'Dropbox Auth',
        `width=${width},height=${height},left=${left},top=${top}`
      );

      if (!popup) {
        reject(new Error('Popup blocked'));
        return;
      }

      // Listen for OAuth callback via postMessage
      const messageHandler = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;

        if (event.data.type === 'DROPBOX_AUTH_SUCCESS') {
          window.removeEventListener('message', messageHandler);
          popup.close();
          this.saveToken(event.data.accessToken);
          resolve(true);
        } else if (event.data.type === 'DROPBOX_AUTH_ERROR') {
          window.removeEventListener('message', messageHandler);
          popup.close();
          reject(new Error(event.data.error));
        }
      };

      window.addEventListener('message', messageHandler);

      // Fallback: check popup URL for access token (fragment-based)
      const checkInterval = setInterval(() => {
        try {
          if (popup.closed) {
            clearInterval(checkInterval);
            window.removeEventListener('message', messageHandler);
            reject(new Error('Authentication cancelled'));
            return;
          }

          const url = popup.location.href;
          if (url.includes('/auth/dropbox/callback')) {
            clearInterval(checkInterval);
            window.removeEventListener('message', messageHandler);
            popup.close();

            const hash = url.split('#')[1];
            const params = new URLSearchParams(hash);
            const accessToken = params.get('access_token');
            const error = params.get('error');

            if (error) {
              reject(new Error(error));
              return;
            }

            if (accessToken) {
              this.saveToken(accessToken);
              resolve(true);
            } else {
              reject(new Error('No access token received'));
            }
          }
        } catch (err) {
          // Cross-origin error - popup hasn't redirected yet
        }
      }, 500);
    });
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    return !!this.accessToken;
  }

  /**
   * Disconnect from Dropbox
   */
  disconnect(): void {
    this.clearToken();
  }

  /**
   * Make API request to Dropbox
   */
  private async apiRequest(endpoint: string, options: RequestInit = {}): Promise<Response> {
    if (!this.accessToken) {
      throw new Error('Not authenticated');
    }

    const response = await fetch(`https://api.dropboxapi.com${endpoint}`, {
      ...options,
      headers: {
        ...options.headers,
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
    });

    if (response.status === 401) {
      // Token expired or invalid
      this.clearToken();
      throw new Error('Authentication expired. Please reconnect.');
    }

    return response;
  }

  /**
   * Upload file to Dropbox
   */
  async uploadFile(path: string, fileBlob: Blob): Promise<void> {
    const response = await this.apiRequest('/2/files/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': JSON.stringify({
          path,
          mode: { '.tag': 'overwrite' },
        }),
      },
      body: fileBlob,
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Failed to upload file: ${error}`);
    }
  }

  /**
   * Download file from Dropbox
   */
  async downloadFile(path: string): Promise<Blob | null> {
    const response = await this.apiRequest('/2/files/download', {
      method: 'POST',
      headers: {
        'Dropbox-API-Arg': JSON.stringify({ path }),
      },
    });

    if (!response.ok) {
      if (response.status === 409) {
        // File not found
        return null;
      }
      throw new Error('Failed to download file');
    }

    return response.blob();
  }

  /**
   * Create folder if it doesn't exist
   */
  private async ensureFolder(path: string): Promise<void> {
    try {
      const response = await this.apiRequest('/2/files/create_folder_v2', {
        method: 'POST',
        body: JSON.stringify({
          path,
          autorename: false,
        }),
      });

      // 409 means folder already exists, which is fine
      if (!response.ok && response.status !== 409) {
        const error = await response.text();
        throw new Error(`Failed to create folder: ${error}`);
      }
    } catch (err: any) {
      if (err.message?.includes('409')) {
        // Folder already exists, that's fine
        return;
      }
      throw err;
    }
  }

  /**
   * Upload book file to Dropbox
   */
  async uploadBookFile(bookId: string, fileBlob: Blob, fileName: string): Promise<void> {
    const folderPath = SYNC_FOLDER_PATH;
    await this.ensureFolder(folderPath);
    const filePath = `${folderPath}/${fileName}`;
    await this.uploadFile(filePath, fileBlob);
  }

  /**
   * Upload sync metadata (reading progress)
   */
  async uploadMetadata(metadata: SyncMetadata): Promise<void> {
    const folderPath = SYNC_FOLDER_PATH;
    await this.ensureFolder(folderPath);
    const metadataPath = `${folderPath}/${SYNC_METADATA_FILE}`;
    const metadataBlob = new Blob([JSON.stringify(metadata, null, 2)], {
      type: 'application/json',
    });
    await this.uploadFile(metadataPath, metadataBlob);
  }

  /**
   * Download sync metadata
   */
  async downloadMetadata(): Promise<SyncMetadata | null> {
    const metadataPath = `${SYNC_FOLDER_PATH}/${SYNC_METADATA_FILE}`;
    const blob = await this.downloadFile(metadataPath);

    if (!blob) {
      return null;
    }

    const text = await blob.text();
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
}

export const dropboxSync = new DropboxSync();
