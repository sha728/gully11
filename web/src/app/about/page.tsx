import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Section } from "@/components/blocks";
import { REPO_URL } from "@/lib/agent-docs";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "About What If XI",
  description: "What If XI is an independent, non-commercial cricket site: ball-by-ball stats for players and grounds, and games built on the same numbers.",
  path: "/about",
});

const P = ({ children }: { children: React.ReactNode }) => <p className="max-w-3xl text-[0.9375rem] leading-relaxed text-foreground/85">{children}</p>;
const A = (props: React.ComponentProps<"a">) => <a className="underline underline-offset-4 hover:text-signal" {...props} />;

export default function About() {
  return (
    <div className="space-y-14">
      <PageHeader kicker="About" title="What If XI" sub="Cricket stats, ball by ball, and games." />

      <Section n={1} title="What it is">
        <div className="space-y-4">
          <P>
            What If XI is an independent cricket site run by one fan. It counts every recorded delivery of men&apos;s Tests,
            ODIs, T20Is and the IPL, and women&apos;s ODIs, T20Is and the WPL, into player pages, head-to-heads and ground records.
          </P>
          <P>
            The same numbers drive the games: the <Link className="underline underline-offset-4 hover:text-signal" href="/xi">XI Builder</Link>,
            where you draft a side across eras and play it in a ball-by-ball match engine, and
            the <Link className="underline underline-offset-4 hover:text-signal" href="/auction">Auction</Link>, an IPL-style room you run
            with friends before simulating the season.
          </P>
        </div>
      </Section>

      <Section n={2} title="How it is made">
        <div className="space-y-4">
          <P>
            The data comes from <A href="https://cricsheet.org">Cricsheet</A>; how it is counted and checked is set out
            in <Link className="underline underline-offset-4 hover:text-signal" href="/methodology">How the numbers work</Link>.
            The site, its API and the data pipeline are open source on <A href={REPO_URL}>GitHub</A>.
          </P>
          <P>
            It is free to use, carries no advertising and asks for no account.
          </P>
        </div>
      </Section>

      <Section n={3} title="Get in touch">
        <P>
          Spotted a wrong figure or have an idea? See <Link className="underline underline-offset-4 hover:text-signal" href="/contact">Contact</Link>.
        </P>
      </Section>
    </div>
  );
}
