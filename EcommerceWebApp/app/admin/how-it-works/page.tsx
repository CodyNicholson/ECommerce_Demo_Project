import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { can, getSessionUser } from "@/lib/session";
import { AccessDenied } from "@/components/admin/AccessDenied";
import { SystemDiagram } from "@/components/how-it-works/SystemDiagram";
import { SequenceDiagram, SequenceLegend } from "@/components/how-it-works/SequenceDiagram";
import { ErDiagram } from "@/components/how-it-works/ErDiagram";
import { FLOWS, PARTICIPANTS, type Flow } from "@/lib/how-it-works/flows";
import { TABLES } from "@/lib/how-it-works/schema";
import { TABLE_DESCRIPTIONS, TABLE_GROUPS, LOGICAL_LINKS, tablesOf, type TableGroup } from "@/lib/how-it-works/tables";

export const metadata: Metadata = { title: "How it works" };

// A guided tour of the whole project for the people the dashboard is demoed to: the parts, how a
// shopper's actions travel through them, where analytics is captured, and every database table.
// Static content; the diagrams are server-rendered SVG built from lib/how-it-works/*.

const SECTIONS = [
  { id: "big-picture", label: "The big picture" },
  { id: "words", label: "Words used here" },
  { id: "flows", label: "Following a shopper" },
  { id: "privacy", label: "Privacy and safety" },
  { id: "database", label: "The database" },
  { id: "tables", label: "Every table" },
];

export default async function HowItWorksPage() {
  const user = await getSessionUser();
  if (!user) redirect("/account/login?next=/admin/how-it-works");
  if (!can(user, "analytics.view")) return <AccessDenied user={user} permission="analytics.view" what="How it works" />;

  return (
    <div className="space-y-14">
      <header id="top" className="scroll-mt-6 space-y-4">
        <Link href="/admin/analytics" className="text-sm font-medium text-emerald-800 hover:underline">
          ← Back to the analytics dashboard
        </Link>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-emerald-800">Technical tour · no experience needed</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">How it works</h1>
          <p className="mt-2 max-w-3xl text-stone-700">
            Harbor &amp; Pine is a demo outdoor store. Behind the storefront are four parts that work together: the <strong>web app</strong> you
            are looking at, an <strong>analytics library</strong> that notes how people shop, the <strong>DIL</strong> that guards the data, and
            the <strong>database</strong> where everything is kept. This page shows each part, follows a shopper from search to order, points out
            every moment analytics is recorded, and lays out every table in the database.
          </p>
        </div>
        <nav aria-label="On this page" className="flex flex-wrap gap-2 text-sm">
          {SECTIONS.map((s, i) => (
            <a key={s.id} href={`#${s.id}`} className="rounded-full border border-stone-200 bg-white px-3 py-1 text-stone-700 hover:border-emerald-700">
              {i + 1}. {s.label}
            </a>
          ))}
        </nav>
      </header>

      <BigPicture />
      <Glossary />
      <Flows />
      <Privacy />
      <Database />
      <TableReference />

      <p className="border-t border-stone-200 pt-6 text-sm text-stone-500">
        Source: EcommerceWebApp (Next.js), EcomAnalyticsLib (TypeScript), EcommerceDIL (Kotlin, Spring Boot) and EcommerceDIL/Database
        (PostgreSQL scripts 01–05) in this repository.{" "}
        <a href="#top" className="font-medium text-emerald-800 hover:underline">
          Back to top ↑
        </a>
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ Shared pieces

function Section({ id, n, title, intro, children }: { id: string; n: number; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-6 space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Part {n}</p>
        <h2 id={`${id}-h`} className="text-2xl font-semibold tracking-tight">
          {title}
        </h2>
        {intro && <div className="mt-2 max-w-3xl space-y-2 text-stone-700">{intro}</div>}
      </div>
      {children}
    </section>
  );
}

function Card({ icon, title, tag, children }: { icon: string; title: string; tag?: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5">
      <p className="text-2xl" aria-hidden>
        {icon}
      </p>
      <h3 className="mt-2 font-semibold text-stone-900">{title}</h3>
      {tag && <p className="text-xs text-stone-500">{tag}</p>}
      <div className="mt-2 space-y-2 text-sm text-stone-700">{children}</div>
    </div>
  );
}

// ------------------------------------------------------------------ 1. The big picture

function BigPicture() {
  return (
    <Section
      id="big-picture"
      n={1}
      title="The big picture"
      intro={
        <p>
          Think of the store as a real shop. The diagram shows who talks to whom: arrows point the way a request travels, and{" "}
          <span className="font-medium text-emerald-800">green</span> marks analytics. Notice that people&apos;s browsers only ever talk to the web
          app, and only the DIL can open the database.
        </p>
      }
    >
      <SystemDiagram />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card icon="🌐" title="The web app" tag="EcommerceWebApp · Next.js and React">
          <p>
            <strong>The shop floor.</strong> It builds every page you see, keeps your cart, and handles sign-in and checkout. When it needs
            facts (prices, stock, your orders) it asks the DIL.
          </p>
          <p className="text-stone-500">Also hosts this admin area, and checks each person&apos;s role before showing a staff page.</p>
        </Card>
        <Card icon="📊" title="The analytics library" tag="EcomAnalyticsLib · TypeScript">
          <p>
            <strong>A quiet clipboard at the door.</strong> A small add-on that runs in the shopper&apos;s browser and notes what people do:
            searches, products viewed, cart changes, checkout steps.
          </p>
          <p className="text-stone-500">It strips personal details, respects “don&apos;t track me” choices and sends notes in small bundles.</p>
        </Card>
        <Card icon="⚙️" title="The DIL" tag="Data integration layer · Kotlin, Spring Boot">
          <p>
            <strong>The stock-room clerk with the only key.</strong> Every read or change goes through it, so the rules (prices, stock,
            permissions) live in one place and apply to the website, the app and the store tills alike.
          </p>
          <p className="text-stone-500">Places orders in one all-or-nothing step and adds up analytics into reports.</p>
        </Card>
        <Card icon="🗄️" title="The database" tag="PostgreSQL">
          <p>
            <strong>The filing cabinets.</strong> 28 tables in two drawers: <em>shop</em> (products, customers, orders…) and{" "}
            <em>analytics</em> (visits, events, searches).
          </p>
          <p className="text-stone-500">Kept apart so behavior data can have its own rules, and never slows down or breaks a sale.</p>
        </Card>
      </div>
      <details className="rounded-2xl border border-stone-200 bg-white p-5 text-sm">
        <summary className="cursor-pointer font-medium text-stone-900">For technical readers: the stack and how it is deployed</summary>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-stone-700">
          <li>Web app: Next.js 16 (App Router, server components and server actions), React 19, Tailwind CSS 4.</li>
          <li>Analytics library: TypeScript with no runtime dependencies; a core tracker, React hooks and components, and a server-side validator.</li>
          <li>DIL: Kotlin on Spring Boot 4 with JdbcClient (plain SQL), OpenAPI docs in Swagger UI; channel APIs for web, mobile and in-store.</li>
          <li>Database: PostgreSQL 16, schemas <code>shop</code> and <code>analytics</code>, created by the scripts in EcommerceDIL/Database.</li>
          <li>Docker Compose runs all of it; an nginx proxy in front of the web app rate-limits public traffic. The DIL and database are not public.</li>
        </ul>
      </details>
    </Section>
  );
}

// ------------------------------------------------------------------ 2. Glossary

const GLOSSARY: [string, string][] = [
  ["Browser", "The program on your phone or computer that shows websites (Chrome, Safari…). The analytics library runs inside it."],
  ["Server", "A computer that answers requests. The web app, the DIL and the database each run on one."],
  ["API", "A menu of requests one program can make of another, like “give me product 42”. The DIL's APIs are its menu."],
  ["Request and response", "One part asks (a request), the other answers (a response). Every arrow in the diagrams is one of these."],
  ["DIL", "Data integration layer: the program that sits between the apps and the database so that only one thing touches the data."],
  ["Database, table, row, column", "A database is a set of tables. A table is like a spreadsheet: each row is one thing (one order), each column one detail (its total)."],
  ["Key", "A key column holds an id number. A table's own key (🔑) names each row; a key pointing at another table (→) links rows together."],
  ["Event", "One note from the analytics library about something a shopper did, such as “searched for lantern, 3 results”."],
  ["Session (visit)", "One stretch of shopping. After 30 minutes without activity, the next action starts a new visit."],
  ["Anonymous id", "A random code stored in the browser so visits from the same browser can be connected, without knowing who it is."],
  ["Batch (bundle)", "Several events sent together in one request, which is lighter than sending each one on its own."],
  ["Cookie", "A small note a website keeps in your browser. Sign-in uses a private cookie that the page's own code cannot read."],
  ["Role and permission", "A permission is one thing you may do (view analytics). A role is a bundle of permissions: Customer, Employee or Admin."],
  ["Transaction", "A group of database changes that succeed or fail together: an order is never half saved."],
];

function Glossary() {
  return (
    <Section id="words" n={2} title="Words used here" intro={<p>A handful of terms come up again and again. Here is what each one means in plain English.</p>}>
      <dl className="grid gap-x-8 gap-y-4 rounded-2xl border border-stone-200 bg-white p-5 text-sm sm:grid-cols-2">
        {GLOSSARY.map(([term, meaning]) => (
          <div key={term}>
            <dt className="font-semibold text-stone-900">{term}</dt>
            <dd className="text-stone-700">{meaning}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

// ------------------------------------------------------------------ 3. Flows

function Flows() {
  return (
    <Section
      id="flows"
      n={3}
      title="Following a shopper"
      intro={
        <>
          <p>
            Each diagram below is a <strong>sequence diagram</strong>: the parts involved stand across the top, and time runs downward. Read
            it like a comic strip, one numbered step at a time. Green steps marked 📊 are where analytics records something.
          </p>
          <p>Flows 1 to 5 are a shopper&apos;s journey. Flow 6 shows how the analytics notes travel to the database, and 7 and 8 are staff tasks.</p>
        </>
      }
    >
      <nav aria-label="Flows" className="flex flex-wrap gap-2 text-sm">
        {FLOWS.map((f) => (
          <a key={f.id} href={`#flow-${f.id}`} className="rounded-full bg-stone-100 px-3 py-1 text-stone-700 hover:bg-stone-200">
            {f.title}
          </a>
        ))}
      </nav>
      <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">How to read the diagrams</p>
        <SequenceLegend />
      </div>
      {FLOWS.map((f) => (
        <FlowBlock key={f.id} flow={f} />
      ))}
    </Section>
  );
}

function FlowBlock({ flow }: { flow: Flow }) {
  const detailed = flow.steps.map((s, i) => ({ s, n: i + 1 })).filter(({ s }) => s.detail);
  return (
    <article id={`flow-${flow.id}`} aria-labelledby={`flow-${flow.id}-h`} className="scroll-mt-6 space-y-4 border-t border-stone-200 pt-8">
      <h3 id={`flow-${flow.id}-h`} className="text-xl font-semibold tracking-tight">
        {flow.title}
      </h3>
      <p className="max-w-3xl text-stone-700">{flow.story}</p>
      <SequenceDiagram flow={flow} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <h4 className="text-sm font-semibold text-emerald-900">📊 What analytics records here</h4>
          {flow.captures.length ? (
            <ul className="mt-2 space-y-2 text-sm">
              {flow.captures.map((c) => (
                <li key={c.event}>
                  <code className="text-xs font-semibold text-emerald-900">{c.event}</code>
                  <span className="block text-stone-700">{c.meaning}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-stone-700">
              Nothing. Staff pages are deliberately not tracked, so demoing the dashboard never adds to the numbers it shows.
            </p>
          )}
        </div>
        {detailed.length > 0 && (
          <div className="rounded-2xl border border-stone-200 bg-white p-5">
            <h4 className="text-sm font-semibold text-stone-900">Step details</h4>
            <ol className="mt-2 space-y-2 text-sm">
              {detailed.map(({ s, n }) => (
                <li key={n} className="flex gap-3">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-stone-100 text-xs font-semibold text-stone-700">
                    {n}
                  </span>
                  <span>
                    <span className="font-medium text-stone-900">{s.label}</span>
                    <span className="block text-stone-600">{s.detail}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
      <p className="text-xs text-stone-500">Parts in this flow: {flow.participants.map((p) => `${PARTICIPANTS[p].label} (${PARTICIPANTS[p].sub})`).join(" · ")}</p>
    </article>
  );
}

// ------------------------------------------------------------------ 4. Privacy

const PRIVACY: [string, string][] = [
  ["No personal details in analytics", "Events carry an internal customer number at most, never a name, email, phone, address or card number. Search words are cleaned twice: in the browser and again on the server."],
  ["Your choice is respected", "If a shopper turns analytics off, nothing is sent. The browser's Global Privacy Control signal marks every event “do not sell or share”."],
  ["Nobody can pretend to be someone else", "The web app decides who the shopper is from its own private sign-in cookie, ignoring whatever the browser claims."],
  ["The dashboard shows totals only", "Reports add things up. A search term appears only after at least two different visits searched for it, so one person's typing is never on screen."],
  ["Staff pages are not tracked", "Events from the admin area are dropped, except signing in and out, which keep visits tidy."],
  ["Bad data can't break a sale", "Analytics lives in its own part of the database with no hard links to orders. If an event is malformed it is thrown away; checkout never waits on analytics."],
  ["Roles are checked every time", "Every staff page and every role change re-checks permissions on the server. The last admin can't be demoted, and the demo admin account is locked."],
  ["The data stays inside", "The DIL and the database are not reachable from the internet. A proxy limits how fast anyone can send requests to the public site."],
];

function Privacy() {
  return (
    <Section id="privacy" n={4} title="Privacy and safety" intro={<p>Collecting behavior data comes with responsibilities. These rules are built into the code, not just written in a policy.</p>}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PRIVACY.map(([title, text]) => (
          <div key={title} className="rounded-2xl border border-stone-200 bg-white p-4 text-sm">
            <h3 className="font-semibold text-stone-900">
              <span aria-hidden className="text-emerald-700">
                ✓{" "}
              </span>
              {title}
            </h3>
            <p className="mt-1 text-stone-700">{text}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}

// ------------------------------------------------------------------ 5. Database diagrams

function Database() {
  return (
    <Section
      id="database"
      n={5}
      title="The database"
      intro={
        <>
          <p>
            The database has 28 tables. A table is like a spreadsheet: each <strong>row</strong> is one thing (one product, one order) and each{" "}
            <strong>column</strong> is one detail about it. Tables link to each other through id numbers: an order row stores the customer&apos;s id
            instead of copying their name, so a name is kept in exactly one place.
          </p>
          <p>
            The diagrams below are <strong>entity-relationship diagrams</strong>, grouped by topic. Each box is a table with its columns; a line
            runs from a column holding an id to the table that id belongs to.
          </p>
        </>
      }
    >
      <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-2xl border border-stone-200 bg-stone-50 p-4 text-xs text-stone-600">
        <span>
          <span className="mr-1 inline-block h-3 w-3 rounded-sm bg-[#064e3b] align-middle" /> table in the <code>shop</code> section
        </span>
        <span>
          <span className="mr-1 inline-block h-3 w-3 rounded-sm bg-[#075985] align-middle" /> table in the <code>analytics</code> section
        </span>
        <span>🔑 the table&apos;s own id (its key)</span>
        <span>
          <code className="text-emerald-800">→ table</code> link the database enforces
        </span>
        <span>
          <code className="text-emerald-800">⇢ table</code> link by id only (dashed line)
        </span>
      </div>
      {TABLE_GROUPS.map((g) => (
        <GroupBlock key={g.id} group={g} />
      ))}
    </Section>
  );
}

function GroupBlock({ group }: { group: TableGroup }) {
  const tables = tablesOf(group);
  return (
    <article id={`db-${group.id}`} aria-labelledby={`db-${group.id}-h`} className="scroll-mt-6 space-y-4 border-t border-stone-200 pt-8">
      <div>
        <h3 id={`db-${group.id}-h`} className="text-xl font-semibold tracking-tight">
          {group.title}
        </h3>
        <p className="mt-1 max-w-3xl text-stone-700">{group.summary}</p>
      </div>
      <ErDiagram group={group} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-stone-200 bg-white p-5 text-sm">
          <h4 className="font-semibold text-stone-900">How they connect</h4>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-700">
            {group.connections.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-5 text-sm">
          <h4 className="font-semibold text-stone-900">What each table holds</h4>
          <dl className="mt-2 space-y-2">
            {tables.map((t) => (
              <div key={t}>
                <dt>
                  <a href={`#table-${t}`} className="font-mono text-xs font-semibold text-emerald-900 hover:underline">
                    {t}
                  </a>
                </dt>
                <dd className="text-stone-700">{TABLE_DESCRIPTIONS[t]}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </article>
  );
}

// ------------------------------------------------------------------ 6. Every table, every column

function TableReference() {
  return (
    <Section
      id="tables"
      n={6}
      title="Every table"
      intro={
        <p>
          The full list, column by column, for anyone who wants the detail. Types are simplified: <em>number</em>, <em>decimal</em> (money and
          rates), <em>text</em>, <em>date &amp; time</em>, <em>yes / no</em>, <em>json</em> (a bundle of details), <em>id (uuid)</em> (a long random
          id) and <em>choice</em> (one of a fixed list, like an order status).
        </p>
      }
    >
      {TABLE_GROUPS.map((g) => (
        <div key={g.id} className="space-y-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{g.title}</h3>
          <div className="divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white">
            {tablesOf(g).map((t) => (
              <TableDetails key={t} name={t} />
            ))}
          </div>
        </div>
      ))}
    </Section>
  );
}

function TableDetails({ name }: { name: string }) {
  const table = TABLES[name];
  return (
    <details id={`table-${name}`} className="group scroll-mt-6 px-5 py-3">
      <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-mono text-sm font-semibold text-stone-900">
          {table.schema}.{name}
        </span>
        <span className="text-xs text-stone-500">{table.columns.length} columns</span>
        <span className="basis-full text-sm text-stone-600">{TABLE_DESCRIPTIONS[name]}</span>
      </summary>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[32rem] text-sm">
          <thead>
            <tr className="border-b border-stone-200 text-left text-xs text-stone-500">
              <th className="py-1.5 font-medium">Column</th>
              <th className="py-1.5 font-medium">Type</th>
              <th className="py-1.5 font-medium">Key</th>
            </tr>
          </thead>
          <tbody>
            {table.columns.map((c) => {
              const logical = LOGICAL_LINKS[`${name}.${c.name}`];
              return (
                <tr key={c.name} className="border-b border-stone-100 last:border-0">
                  <td className="py-1.5 font-mono text-xs text-stone-900">{c.name}</td>
                  <td className="py-1.5 text-stone-600">{c.type}</td>
                  <td className="py-1.5 text-stone-700">
                    {c.pk && "🔑 own id "}
                    {c.fk && (
                      <a href={`#table-${c.fk}`} className="text-emerald-800 hover:underline">
                        → {c.fk}
                      </a>
                    )}
                    {!c.fk && logical && (
                      <a href={`#table-${logical}`} className="text-emerald-800 hover:underline">
                        ⇢ {logical} (by id)
                      </a>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}
