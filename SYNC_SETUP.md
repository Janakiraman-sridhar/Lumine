# Cloud Sync Setup Guide

This app supports syncing your books and reading progress with Google Drive and Dropbox.

## Features

- **Reading Progress Sync**: Automatically sync your reading progress (current page, chapter, progress percentage) across devices
- **Book File Sync**: Upload and sync your book files (EPUB/PDF) to cloud storage
- **Metadata Sync**: Sync book metadata including titles, authors, and reading status

## Setup Instructions

### Google Drive Sync

1. **Create a Google Cloud Project**:
   - Go to [Google Cloud Console](https://console.cloud.google.com/)
   - Create a new project or select an existing one
   - Enable the Google Drive API

2. **Create OAuth Credentials**:
   - Go to "APIs & Services" > "Credentials"
   - Click "Create Credentials" > "OAuth client ID"
   - Choose "Web application"
   - Add authorized redirect URIs:
     - `http://localhost:5173/auth/google/callback` (for development)
     - `https://yourdomain.com/auth/google/callback` (for production)

3. **Get Client ID**:
   - Copy the Client ID from the credentials page
   - Add it to your `.env` file as `VITE_GOOGLE_CLIENT_ID`

**Note**: Google OAuth requires exchanging the authorization code for tokens server-side for security. For production, you'll need a backend endpoint to handle the token exchange. For development/testing, you can use a proxy server or implement a simple backend endpoint.

### Dropbox Sync

1. **Create a Dropbox App**:
   - Go to [Dropbox App Console](https://www.dropbox.com/developers/apps)
   - Click "Create app"
   - Choose "Scoped access" > "Full Dropbox"
   - Name your app and click "Create app"

2. **Configure OAuth**:
   - In your app settings, add redirect URIs:
     - `http://localhost:5173/auth/dropbox/callback` (for development)
     - `https://yourdomain.com/auth/dropbox/callback` (for production)

3. **Get App Key**:
   - Copy the App Key from your app settings
   - Add it to your `.env` file as `VITE_DROPBOX_APP_KEY`

## Environment Variables

Create a `.env` file in the root directory with:

```env
VITE_GOOGLE_CLIENT_ID=your_google_client_id_here
VITE_DROPBOX_APP_KEY=your_dropbox_app_key_here
```

## Usage

1. **Connect to Cloud Storage**:
   - Go to Profile page
   - Scroll to "Cloud Sync" section
   - Click "Connect" for Google Drive or Dropbox
   - Authorize the app in the popup window

2. **Sync Your Library**:
   - After connecting, click "Sync" to upload your books and reading progress
   - The sync process will:
     - Upload reading progress metadata
     - Upload book files to cloud storage
     - Create a sync folder in your cloud storage

3. **Restore from Cloud**:
   - On a new device, connect to the same cloud storage account
   - Your reading progress will be automatically restored

## Security Notes

- Access tokens are stored in browser localStorage
- For production use, consider implementing token encryption
- Google Drive sync requires a backend proxy for secure token exchange
- Dropbox sync works entirely client-side

## Troubleshooting

- **"Popup blocked"**: Make sure your browser allows popups for this site
- **"Authentication failed"**: Check that your OAuth credentials are correct
- **"Sync failed"**: Ensure you have internet connectivity and sufficient cloud storage space
- **"Not authenticated"**: Try disconnecting and reconnecting your cloud storage account
