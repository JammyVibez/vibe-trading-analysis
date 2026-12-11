import assert from "node:assert/strict";
import test from "node:test";
import {
  addOrUpdateVerifiedEconomicEvent,
  classifyCalendarEventCategory,
  computeCalendarEventStatus,
  deduplicateArticles,
  isValidExternalHttpUrl,
  listMarketIntelligenceForUser,
  parseRssOrAtomXml,
  stripHtmlToPlainText,
} from "./marketIntelligence.js";
import type { UserProfile } from "./journalStore.js";

function makeTestUser(overrides: Partial<UserProfile>): UserProfile {
  const now = new Date().toISOString();
  return {
    id: "usr_test",
    email: "trader@example.com",
    displayName: "Trader Test",
    handle: "tradertest",
    bio: "",
    avatarColor: "#17C6B8",
    role: "free_student",
    emailVerified: true,
    onboardingStep: 3,
    learningInterests: ["Macro", "Forex"],
    learningGoals: ["Consistency"],
    membershipTier: "free",
    xpPoints: 0,
    streakDays: 0,
    followedUserIds: [],
    remindedClassIds: [],
    notificationSettings: {
      signals: true,
      community: true,
      academy: true,
      directMessages: true,
      announcements: true,
      economicAlerts: true,
      breakingNews: true,
      emailAlerts: false,
    },
    privacySettings: {
      showProfilePublicly: true,
      allowDirectMessages: true,
      showProgressOnLeaderboard: true,
    },
    experienceLevel: "Beginner",
    tradingStyle: "Intraday",
    preferredMarkets: ["Crypto", "Forex"],
    preferredPlatform: "TradingView",
    preferredAnalysisMode: "ict_smc",
    defaultRiskPct: 1,
    startingCapitalUsd: 100,
    accountCurrency: "USD",
    onboardingCompleted: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

test("parseRssOrAtomXml parses RSS and Atom items, sanitizes HTML, and rejects unsafe URLs", () => {
  const nowRfc = new Date().toUTCString();
  const sampleRss = `
    <rss version="2.0">
      <channel>
        <item>
          <title><![CDATA[US CPI &amp; Core Inflation Cool Faster Than Forecast]]></title>
          <link>https://www.cnbc.com/2026/12/11/us-cpi-report.html?utm_source=test</link>
          <description>&lt;p&gt;Headline inflation eased to &lt;strong&gt;2.7%&lt;/strong&gt; year-on-year.&lt;/p&gt;</description>
          <pubDate>${nowRfc}</pubDate>
          <dc:creator>Macro Desk</dc:creator>
        </item>
        <item>
          <title>Malicious Link Should Be Dropped</title>
          <link>javascript:alert(1)</link>
          <pubDate>${nowRfc}</pubDate>
        </item>
      </channel>
    </rss>
  `;

  const articles = parseRssOrAtomXml(sampleRss, {
    id: "src_test",
    name: "CNBC Economy",
    category: "Macro",
    reportingType: "original",
  });

  assert.equal(articles.length, 1);
  assert.equal(articles[0].title, "US CPI & Core Inflation Cool Faster Than Forecast");
  assert.equal(articles[0].summary, "Headline inflation eased to 2.7% year-on-year.");
  assert.equal(articles[0].author, "Macro Desk");
  assert.equal(articles[0].isBreaking, true);
  assert.equal(articles[0].category, "Macro");

  assert.equal(isValidExternalHttpUrl("https://www.bls.gov/cpi/"), true);
  assert.equal(isValidExternalHttpUrl("javascript:alert(1)"), false);
  assert.equal(isValidExternalHttpUrl("file:///etc/passwd"), false);
  assert.equal(stripHtmlToPlainText("<script>evil()</script><p>Fed &amp; ECB hold</p>"), "Fed & ECB hold");
});

test("deduplicateArticles merges duplicate UTM URLs and identical normalized titles", () => {
  const now = new Date().toISOString();
  const parsed = parseRssOrAtomXml(
    `<rss><channel>
      <item>
        <title>Bitcoin Rallies Above Key Resistance</title>
        <link>https://cointelegraph.com/news/btc-rally?utm_source=a</link>
        <description>First feed entry.</description>
        <pubDate>${now}</pubDate>
      </item>
      <item>
        <title>Bitcoin Rallies Above Key Resistance</title>
        <link>https://cointelegraph.com/news/btc-rally?utm_campaign=b</link>
        <description>Duplicate entry.</description>
        <pubDate>${now}</pubDate>
      </item>
    </channel></rss>`,
    {
      id: "src_crypto",
      name: "Cointelegraph",
      category: "Crypto",
      reportingType: "original",
    }
  );

  const deduped = deduplicateArticles(parsed);
  assert.equal(deduped.length, 1);
});

test("classifyCalendarEventCategory and computeCalendarEventStatus handle CPI, NFP, FOMC accurately", () => {
  assert.equal(classifyCalendarEventCategory("Core CPI m/m"), "Core CPI");
  assert.equal(classifyCalendarEventCategory("CPI y/y"), "CPI");
  assert.equal(classifyCalendarEventCategory("Non-Farm Employment Change"), "NFP");
  assert.equal(classifyCalendarEventCategory("FOMC Statement"), "FOMC");
  assert.equal(classifyCalendarEventCategory("Official Bank Rate"), "Interest Rate");

  const futureIso = new Date(Date.now() + 3 * 3600_000).toISOString();
  const liveIso = new Date(Date.now() + 10 * 60_000).toISOString();
  const pastOldIso = new Date(Date.now() - 48 * 3600_000).toISOString();

  assert.equal(computeCalendarEventStatus(futureIso), "upcoming");
  assert.equal(computeCalendarEventStatus(liveIso), "live_window");
  assert.equal(computeCalendarEventStatus(liveIso, "2.8%"), "released");
  assert.equal(computeCalendarEventStatus(pastOldIso, "2.8%"), "historical");
});

test("listMarketIntelligenceForUser enforces server-side Free vs Premium gating", () => {
  addOrUpdateVerifiedEconomicEvent({
    title: "US CPI y/y",
    currency: "USD",
    impact: "High",
    scheduledAtUtc: new Date().toISOString(),
    previousValue: "2.9%",
    forecastValue: "2.8%",
    sourceName: "U.S. BLS",
    sourceUrl: "https://www.bls.gov/cpi/",
  });

  const freeUser = makeTestUser({ role: "free_student", membershipTier: "free" });
  const premiumUser = makeTestUser({
    id: "usr_prem",
    role: "premium_student",
    membershipTier: "premium",
    premiumExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  });

  const freeSnapshot = listMarketIntelligenceForUser(freeUser);
  const premSnapshot = listMarketIntelligenceForUser(premiumUser);

  assert.equal(freeSnapshot.hasPremiumAccess, false);
  assert.equal(premSnapshot.hasPremiumAccess, true);
  assert.ok(freeSnapshot.calendarEvents.some((e) => e.title === "US CPI y/y"));
});
