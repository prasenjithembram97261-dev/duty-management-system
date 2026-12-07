import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl =
  process.env.CAPACITOR_SERVER_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  "https://duty-management-system.vercel.app";

const config: CapacitorConfig = {
  appId: "com.khanenterprise.dutymanagement",
  appName: "Duty Management System",
  webDir: "capacitor-www",
  server: {
    url: serverUrl,
    cleartext: false,
    androidScheme: "https",
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1800,
      launchAutoHide: true,
      backgroundColor: "#060b16",
      androidScaleType: "CENTER_CROP",
      showSpinner: true,
      spinnerColor: "#6366f1",
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#060b16",
    },
  },
};

export default config;
