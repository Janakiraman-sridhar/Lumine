import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

export default function OAuthCallbackPage() {
  const [searchParams] = useSearchParams();
  
  useEffect(() => {
    // Determine provider from URL path
    const path = window.location.pathname;
    const isGoogle = path.includes('/auth/google/callback');
    const isDropbox = path.includes('/auth/dropbox/callback');

    // Extract token from URL
    const hash = window.location.hash.substring(1);
    const params = new URLSearchParams(hash);
    const queryParams = new URLSearchParams(window.location.search);

    if (isGoogle) {
      // Google uses query params
      const code = queryParams.get('code');
      const error = queryParams.get('error');

      if (code && !error) {
        // Send code to parent window
        if (window.opener) {
          window.opener.postMessage({
            type: 'GOOGLE_DRIVE_AUTH_CODE',
            code,
          }, window.location.origin);
        }
      } else if (error) {
        window.opener?.postMessage({
          type: 'GOOGLE_DRIVE_AUTH_ERROR',
          error,
        }, window.location.origin);
      }
    } else if (isDropbox) {
      // Dropbox uses hash fragment
      const accessToken = params.get('access_token');
      const error = params.get('error');

      if (accessToken && !error) {
        if (window.opener) {
          window.opener.postMessage({
            type: 'DROPBOX_AUTH_SUCCESS',
            accessToken,
          }, window.location.origin);
        }
      } else if (error) {
        window.opener?.postMessage({
          type: 'DROPBOX_AUTH_ERROR',
          error,
        }, window.location.origin);
      }
    }

    // Close popup after a short delay
    setTimeout(() => {
      window.close();
    }, 500);
  }, [searchParams]);

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '100vh',
      fontFamily: 'system-ui, -apple-system, sans-serif',
    }}>
      <div style={{ textAlign: 'center' }}>
        <p>Completing authentication...</p>
        <p style={{ fontSize: '14px', color: '#666', marginTop: '8px' }}>
          This window will close automatically.
        </p>
      </div>
    </div>
  );
}
