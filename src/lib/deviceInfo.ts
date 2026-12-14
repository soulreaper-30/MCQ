export interface DeviceSummary {
  deviceInfo: string;
  browserInfo: string;
}

export function detectDeviceAndBrowser(userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : ''): DeviceSummary {
  const ua = userAgent || '';

  let deviceInfo = 'Desktop / Laptop';
  if (/iPhone/i.test(ua)) deviceInfo = 'iPhone';
  else if (/iPad/i.test(ua)) deviceInfo = 'iPad';
  else if (/Android/i.test(ua)) {
    deviceInfo = /Mobile/i.test(ua) ? 'Android Smartphone' : 'Android Tablet';
  } else if (/Windows/i.test(ua)) deviceInfo = 'Windows PC';
  else if (/Macintosh/i.test(ua)) deviceInfo = 'Mac';
  else if (/Linux/i.test(ua)) deviceInfo = 'Linux PC';

  let browserInfo = 'Unknown Browser';
  if (/EdgA|EdgiOS|Edg\//i.test(ua)) browserInfo = 'Microsoft Edge';
  else if (/OPR|Opera/i.test(ua)) browserInfo = 'Opera';
  else if (/SamsungBrowser/i.test(ua)) browserInfo = 'Samsung Internet';
  else if (/CriOS/i.test(ua)) browserInfo = 'Chrome (iOS)';
  else if (/FxiOS/i.test(ua)) browserInfo = 'Firefox (iOS)';
  else if (/Firefox\//i.test(ua)) browserInfo = 'Mozilla Firefox';
  else if (/Chrome\//i.test(ua) && /Android/i.test(ua)) browserInfo = 'Chrome (Android)';
  else if (/Chrome\//i.test(ua)) browserInfo = 'Google Chrome';
  else if (/Safari\//i.test(ua) && (/iPhone|iPad/i.test(ua) || !/Chrome/i.test(ua))) {
    browserInfo = /iPhone|iPad/i.test(ua) ? 'Safari (iOS)' : 'Safari';
  }

  return { deviceInfo, browserInfo };
}
