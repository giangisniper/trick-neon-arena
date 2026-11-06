import SiteHeader from "@/components/site/SiteHeader";
import Hero from "@/components/site/Hero";
import { CommunitySection, DownloadSection, GameSection, NewsSection, SiteFooter } from "@/components/site/Sections";
import ArenaSection from "@/components/arena/ArenaSection";
import TowerSection from "@/components/tower/TowerSection";

/**
 * Homepage order matters: hero -> standalone arena -> tower -> community/news.
 * The arena and tower are independent experiences (own canvas, camera, loop),
 * loaded lazily when scrolled near.
 */
export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <GameSection />
        <ArenaSection />
        <TowerSection />
        <CommunitySection />
        <NewsSection />
        <DownloadSection />
      </main>
      <SiteFooter />
    </>
  );
}
