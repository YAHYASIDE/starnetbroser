"use client";

import { useState } from "react";
import type { StarlinkAccountSummary } from "@starnet/shared";
import type { Client } from "@/lib/clientStore";
import { changesOwner, clientRepLinks, type ClientRepChange, type ClientRepLink } from "@/lib/clientRepLink";
import { currentRepOfClient } from "@/lib/repClients";
import type { RepresentativeStore } from "@/lib/repStore";
import { PartySheet } from "./AccountsSection";

interface PanelProps {
  client: Client;
  accounts: StarlinkAccountSummary[];
  representatives: RepresentativeStore;
  onChange: (change: ClientRepChange) => void;
}

/** 🤝 «مندوب الزبون»: the reps on this customer, each with «✕ إزالة», and a rep put on or changed (lib/clientRepLink.ts). */
export function ClientRepPanel({ client, accounts, representatives, onChange }: PanelProps) {
  const [removing, setRemoving] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const [asHis, setAsHis] = useState(false);
  const [withDevices, setWithDevices] = useState(true);

  const total = accounts.filter((a) => a.clientId === client.id && !a.deletedAt).length;
  const links = clientRepLinks(client, accounts).filter((l) => representatives[l.repId]);
  const nameOf = (id: string | undefined) => (id ? (representatives[id]?.name ?? "المندوب") : "حسابك");
  const owner = currentRepOfClient(client);
  // He is offered again while something of the customer is not his yet.
  const complete = (l: ClientRepLink) => l.kind === "owner" || (total > 0 ? l.devices === total : client.repLinks?.[l.repId] === true);
  const choices = Object.values(representatives)
    .filter((r) => !links.some((l) => l.repId === r.id && complete(l)))
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));

  const how = (l: ClientRepLink) =>
    l.kind === "owner"
      ? `الزبون زبونه، وما عليه يُكتب على المندوب${l.devices ? ` · ${l.devices} جهاز` : ""}`
      : l.kind === "devices"
        ? `زبونك أنت، والمندوب له ${l.devices === total ? "أجهزته كلها" : `${l.devices} من ${total} أجهزة`}`
        : client.repLinks?.[l.repId]
          ? "اسمه فقط، بلا أجهزة"
          : "كان مندوبه سابقًا، بقي اسمه فقط";

  const add = (carry: boolean) => target && onChange({ type: "add", repId: target, as: asHis ? "his" : "ours", devices: withDevices, carry });
  const remove = (repId: string, carry: boolean) => onChange({ type: "remove", repId, carry });
  const pick = (id: string) => {
    setTarget(id);
    // «زبائنه يبقون عندي» → the customer stays the operator's; any other rep takes him over, as everywhere else.
    setAsHis(!representatives[id]?.customersStay);
    setWithDevices(true);
  };

  const chosen = target ? representatives[target] : undefined;
  const asks = target ? changesOwner(client, { type: "add", repId: target, as: asHis ? "his" : "ours", devices: withDevices, carry: true }) : false;

  return (
    <div className="client-rep-panel">
      {links.length === 0 && !picking && <p className="settings-hint">هذا الزبون لك أنت، بلا مندوب.</p>}
      {links.map((l) => (
        <div key={l.repId} className="client-rep-row">
          <div className="client-rep-row-head">
            <div>
              <strong>🤝 {nameOf(l.repId)}</strong>
              <small>{how(l)}</small>
            </div>
            {removing !== l.repId && (
              <button type="button" className="client-rep-remove" onClick={() => (setRemoving(l.repId), setPicking(false), setTarget(null))}>
                ✕ إزالة
              </button>
            )}
          </div>
          {removing === l.repId && (
            <div className="client-rep-ask">
              {l.devices > 0 && (
                <p>
                  📡 أجهزة هذا الزبون التي عنده ({l.devices}) ترجع إليك: تختفي من هاتفه، ولا تُحسب له نسبة على التجديدات القادمة.
                </p>
              )}
              <p>{l.kind === "name" ? "يُزال الاسم فقط، ولا يتغير أي حساب." : "ما سُجّل من قبل يبقى كما هو في حسابه."}</p>
              {l.kind === "owner" ? (
                <>
                  <p>
                    <strong>وما على الزبون حتى الآن؟</strong>
                  </p>
                  <div className="client-rep-buttons">
                    <button type="button" className="dialog-primary" onClick={() => remove(l.repId, true)}>
                      👤 ينتقل إلى الزبون
                    </button>
                    <button type="button" className="dialog-secondary" onClick={() => remove(l.repId, false)}>
                      🤝 يبقى على {nameOf(l.repId)}
                    </button>
                  </div>
                </>
              ) : (
                <div className="client-rep-buttons">
                  <button type="button" className="client-rep-remove" onClick={() => remove(l.repId, true)}>
                    ✕ أزل {nameOf(l.repId)}
                  </button>
                  <button type="button" className="dialog-secondary" onClick={() => setRemoving(null)}>
                    إلغاء
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ))}

      {!picking && choices.length > 0 && (
        <button type="button" className={links.length ? "dialog-secondary" : "dialog-primary"} onClick={() => (setPicking(true), setRemoving(null))}>
          {links.length ? "🔁 مندوب آخر" : "＋ أضف مندوبًا"}
        </button>
      )}

      {picking && (
        <>
          <p className="settings-hint">اختر المندوب:</p>
          <div className="client-rep-choices" role="radiogroup" aria-label="المندوب">
            {choices.map((r) => (
              <button key={r.id} type="button" role="radio" aria-checked={target === r.id} className={target === r.id ? "client-rep-choice is-on" : "client-rep-choice"} onClick={() => pick(r.id)}>
                {r.name}
              </button>
            ))}
          </div>
        </>
      )}

      {picking && chosen && (
        <div className="client-rep-ask">
          {chosen.customersStay && (
            <label className="client-rep-check">
              <input type="checkbox" checked={asHis} onChange={(e) => setAsHis(e.target.checked)} />
              <span>اجعله زبون {chosen.name} بالكامل (التجديدات القادمة تُكتب على المندوب)</span>
            </label>
          )}
          {!asHis && total > 0 && (
            <label className="client-rep-check">
              <input type="checkbox" checked={withDevices} onChange={(e) => setWithDevices(e.target.checked)} />
              <span>📡 أعطه أجهزة الزبون أيضًا ({total})</span>
            </label>
          )}
          <p>
            {asHis
              ? `يصير زبون ${chosen.name}: التجديدات القادمة تُكتب على المندوب${total ? `، وأجهزته (${total}) تصير عنده` : ""}.`
              : withDevices && total > 0
                ? `يبقى زبونك وما عليه لك. ${chosen.name} مندوبه، وله نسبته على التجديدات القادمة لأجهزته.`
                : `يبقى زبونك، ويظهر عليه اسم ${chosen.name} فقط.`}
          </p>
          {asHis && chosen.customersHidden && <p>🔒 زبائن {chosen.name} مخفيون عندك، فسيختفي هذا الزبون من قائمتك.</p>}
          {asks ? (
            <>
              <p>
                <strong>وما على الزبون حتى الآن؟</strong>
              </p>
              <div className="client-rep-buttons">
                <button type="button" className="dialog-primary" onClick={() => add(true)}>
                  🔁 ينتقل إلى {asHis ? chosen.name : "الزبون"}
                </button>
                <button type="button" className="dialog-secondary" onClick={() => add(false)}>
                  📌 يبقى على {owner ? nameOf(owner) : "الزبون لك"}
                </button>
              </div>
            </>
          ) : (
            <button type="button" className="dialog-primary" onClick={() => add(true)}>
              ✓ أضف {chosen.name}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function ClientRepSheet({ onClose, ...panel }: PanelProps & { onClose: () => void }) {
  return (
    <PartySheet title={`🤝 مندوب ${panel.client.name}`} onClose={onClose}>
      <ClientRepPanel {...panel} />
    </PartySheet>
  );
}
