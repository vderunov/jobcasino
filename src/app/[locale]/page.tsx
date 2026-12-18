import Image from "next/image";
import { getDictionary } from "@/i18n/dictionaries.ts";
import { GithubMark } from "@/shared/ui/github-mark.tsx";
import { Icon } from "@/shared/ui/icon.tsx";
import { LocaleSwitcher } from "@/shared/ui/locale-switcher.tsx";
import { HeroVideo } from "./hero-video.tsx";
import styles from "./page.module.css";
import poster from "./palm-poster.jpg";

export default async function LandingPage() {
  const { locale, t } = await getDictionary();
  const repoUrl = process.env.NEXT_PUBLIC_REPO_URL ?? "https://github.com";

  return (
    <>
      <section className={styles.hero}>
        {/* The first frame of the video, sized and encoded per screen (AVIF/WebP). Imported, so
            its URL carries a content hash and the optimized copies are cached for good. The video
            fades in over it once it plays. */}
        <Image
          src={poster}
          alt=""
          fill
          sizes="100vw"
          preload
          fetchPriority="high"
          className={styles.poster}
        />
        <HeroVideo pause={t.landing.pauseVideo} play={t.landing.playVideo} />
        <header className={`container ${styles.header}`}>
          <span className={styles.logo}>jobcasino</span>
          <div className={styles.nav}>
            <LocaleSwitcher current={locale} label={t.nav.language} />
            <a href={`/${locale}/sign-in`} className={styles.signIn}>
              <Icon name="user" size={18} />
              {t.nav.signIn}
            </a>
          </div>
        </header>

        <main className={`container ${styles.heroBody}`}>
          <h1 className={styles.title}>
            {t.landing.titleLead} <em>{t.landing.titleAccent}</em>
          </h1>
          <p className={styles.tagline}>{t.landing.tagline}</p>
          <div className={styles.ctas}>
            <a href={`/${locale}/candidate`} className={styles.ctaPrimary}>
              <Icon name="briefcase" />
              {t.landing.findJob}
            </a>
            <a href={`/${locale}/employer`} className={styles.ctaSecondary}>
              <Icon name="building" />
              {t.landing.hire}
            </a>
          </div>
        </main>
      </section>

      <footer className={styles.footer}>
        <div className={`container ${styles.footerInner}`}>
          <span className={styles.logoDark}>jobcasino</span>
          <span>{t.landing.footer}</span>
          <a href={`/${locale}/spins`} className={styles.credit}>
            {t.spinLog.footerLink}
          </a>
          <a
            href="https://www.pexels.com/video/serene-palm-tree-silhouette-against-sky-39597706/"
            className={styles.credit}
          >
            {t.landing.videoCredit}
          </a>
          <a
            href={repoUrl}
            className={styles.github}
            aria-label={t.nav.source}
            title={t.nav.source}
          >
            <GithubMark />
          </a>
        </div>
      </footer>
    </>
  );
}
