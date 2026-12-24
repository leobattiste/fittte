"use client";
import { useCallback, useEffect, useState } from "react";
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
      <Group header="Messages" footer="When off, people you haven't talked with can't send you new message requests.">
        <Row label="Receive message requests" right={<Switch label="Receive message requests" checked={me.allowRequests}
          onChange={async value => { if (await updateProfile({ allowRequests: value })) showToast(value ? "Message requests on" : "Message requests off"); }} />} />
      </Group>
      <Group header="Profile" footer="Your name, photo, bio, activities and rates stay visible so clients can book you. Your details, links and photos show only to people you've talked or booked with.">
        <Row label="Private profile" right={<Switch label="Private profile" checked={me.isPrivate}
          onChange={async value => { if (await updateProfile({ isPrivate: value })) showToast(value ? "Your profile is private" : "Your profile is public"); }} />} />
      </Group>
      <h2 className="mx-8 mb-2 mt-7 text-subhead text-muted">Blocked people</h2>
      {list && list.length ? (
        <ul className="group-list mx-4">
          {list.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar person={p} size={44} />
              <div className="min-w-0 flex-1"><p className="truncate text-body">{p.name}</p>{p.username && <p className="text-footnote text-muted">@{p.username}</p>}</div>
              <Button variant="tinted" small onClick={async () => { if (await setBlocked(p.id, false)) showToast(`${p.name.split(" ")[0]} unblocked`); }}>Unblock</Button>
            </li>
          ))}
        </ul>
      ) : list ? <Empty title="No one blocked" text="People you block can't message you, follow you or book you." />
        : failed ? <LoadError text="We couldn't load your blocked list." onRetry={load} /> : <Skeleton className="mx-4 h-[78px] rounded-card" />}
    </>
  );
}
