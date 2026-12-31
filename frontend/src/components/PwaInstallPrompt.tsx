import { useEffect, useState } from "react";
import { Download, Smartphone, Wifi, WifiOff, X } from "lucide-react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export default function PwaInstallPrompt() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [iosInstallHint, setIosInstallHint] = useState(false);
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setInstalled(standalone);

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    setIosInstallHint(isIos && !standalone);

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
    };
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  async function install() {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === "accepted") setInstalled(true);
    setInstallEvent(null);
  }

  const showInstall = !installed && !dismissed && (Boolean(installEvent) || iosInstallHint);

  if (!showInstall && online) return null;

  return (
    <section className={"pwa-status-banner" + (!online ? " is-offline" : "")}>
      <span className="pwa-status-icon">{online ? <Smartphone size={18} /> : <WifiOff size={18} />}</span>
      <div className="pwa-status-copy">
        <strong>{!online ? "You're offline" : "Take TakaFlow with you"}</strong>
        <p>{!online
          ? "Your saved local records remain available. New pages and uncached files may need a connection."
          : iosInstallHint && !installEvent
            ? "On iPhone or iPad, use Share, then Add to Home Screen to install TakaFlow."
            : "Install the app for a dedicated window and offline access to pages you've already opened."}</p>
      </div>
      {installEvent && !installed && <button className="button-secondary compact" onClick={() => void install()} type="button"><Download size={14} />Install</button>}
      {iosInstallHint && !installEvent && <span className="pwa-share-hint"><Smartphone size={14} />Share · Add to Home Screen</span>}
      {!online && <span className="pwa-connectivity"><Wifi size={14} />Offline</span>}
      {online && <button className="icon-button" onClick={() => setDismissed(true)} type="button" aria-label="Dismiss install information"><X size={15} /></button>}
    </section>
  );
}
