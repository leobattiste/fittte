"use client";
import { useCallback, useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { Avatar, Button, Empty, Group, LoadError, Row, Skeleton, Switch } from "@/components/ui";
import type { Person } from "@/lib/types";

export default function Blocked() {
  const { loadBlocked, setBlocked, showToast, blocked, me, ready, updateProfile } = useApp();
  const [list, setList] = useState<Person[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => { setFailed(false); loadBlocked().then(setList).catch(() => setFailed(true)); }, [loadBlocked]);
  useEffect(() => { if (ready) load(); }, [ready, load, blocked.length]);
  return (
    <>
      <Group header={t("Messages")} footer={t("Everyone can message you. When this is on, messages from new people wait in Requests until you answer.")}>
        <Row label={t("Send new messages to Requests")} right={<Switch label={t("Send new messages to Requests")} checked={me.newToRequests}
          onChange={async value => { if (await updateProfile({ newToRequests: value })) showToast(t("Saved")); }} />} />
      </Group>
      <h2 className="mx-8 mb-2 mt-7 text-subhead text-muted">{t("Blocked people")}</h2>
      {list && list.length ? (
        <ul className="group-list mx-4">
          {list.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar person={p} size={44} />
              <div className="min-w-0 flex-1"><p className="truncate text-body">{p.name}</p>{p.username && <p className="text-footnote text-muted">@{p.username}</p>}</div>
              <Button variant="tinted" small onClick={async () => { if (await setBlocked(p.id, false)) showToast(t("Unblocked")); }}>{t("Unblock")}</Button>
            </li>
          ))}
        </ul>
      ) : list ? <Empty title={t("No one blocked")} text={t("People you block can't message you or book you.")} />
        : failed ? <LoadError text={t("We couldn't load this. Check your connection and try again.")} onRetry={load} /> : <Skeleton className="mx-4 h-[78px] rounded-card" />}
    </>
  );
}
