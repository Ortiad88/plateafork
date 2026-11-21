import { useState } from "react";
import { Mark } from "../components/Logo";
import { Alert, TextField } from "../components/ui";
import { serverUrl, setServerUrl } from "../api/client";
import { useSession } from "../session";
import { useT } from "../i18n";

/** Server non raggiungibile: si chiede l'indirizzo, come fanno le app. */
export default function Connect() {
  const t = useT();
  const { reload } = useSession();
  const [url, setUrl] = useState(serverUrl());
  const [busy, setBusy] = useState(false);
  return (
    <div className="glass-center">
      <div className="acct__aura" aria-hidden />
      <form
        className="glass-card"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setServerUrl(url);
          await reload();
          setBusy(false);
        }}
      >
        <div className="glass-card__head">
          <Mark size={56} />
          <h1 className="glass-card__title">{t("connect.title")}</h1>
        </div>
        <Alert tone="warning">{t("connect.unreachable")}</Alert>
        <TextField label={t("connect.address")} placeholder="http://192.168.1.10:8096" mono value={url} onChange={(e) => setUrl(e.target.value)} hint={t("connect.hint")} />
        <button className="pl-btn pl-btn--primary pl-btn--lg title__play" disabled={busy}>{t("connect.connect")}</button>
      </form>
    </div>
  );
}
