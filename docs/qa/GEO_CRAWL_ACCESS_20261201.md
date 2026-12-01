# Crawl access audit — 2026-12-01

Previous live-host audit checked the sitemap reference but did not evaluate individual robots groups or snippet restrictions. This patch retains the original wildcard allow policy while naming search and fetcher agents. It adds an actual production robots policy check, static answer/citation verification, canonical Open Graph URLs, and diagnostic synthetic User-Agent requests.

Synthetic headers do not establish verified provider IP access. Investigate Cloudflare AI Crawl Control, Bot Preference Sync, WAF and verified-bot logs if problems are reported. Do not disable site-wide security or change training permissions solely to improve a score. Existing training permissions are unchanged.

References: https://developers.google.com/search/docs/appearance/ai-features ; https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec ; https://developers.cloudflare.com/bots/additional-configurations/managed-robots-txt/ ; https://developers.openai.com/api/docs/bots ; https://docs.perplexity.ai/docs/resources/perplexity-crawlers .

No calculator formulas, public routes, preview noindex, HOLD exclusions, dependencies or keyword routing changed. Search Console and actual search/AI citation outcomes remain separate evidence.
