/**
 * Extracts product information from JSON-LD / Schema.org structured data
 * and Open Graph meta tags — NO AI calls needed.
 *
 * Most shopping sites (Shopify, WooCommerce, Magento, BigCommerce)
 * embed Schema.org Product data as JSON-LD for Google Search.
 */

export interface ExtractedProductData {
  name: string | null;
  price: string | null;
  priceCurrency: string | null;
  availability: 'in_stock' | 'out_of_stock' | 'unknown';
  sku: string | null;
  brand: string | null;
  imageUrl: string | null;
  confidence: number;
}

const EMPTY_RESULT: ExtractedProductData = {
  name: null,
  price: null,
  priceCurrency: null,
  availability: 'unknown',
  sku: null,
  brand: null,
  imageUrl: null,
  confidence: 0,
};

/**
 * Self-contained function that runs inside a page via chrome.scripting.executeScript.
 * Extracts product data from JSON-LD, microdata, OG tags, and DOM heuristics.
 */
function extractProductFromPageFn(): ExtractedProductData {
  const result: ExtractedProductData = {
    name: null,
    price: null,
    priceCurrency: null,
    availability: 'unknown',
    sku: null,
    brand: null,
    imageUrl: null,
    confidence: 0,
  };

  try {
    // ── 1. JSON-LD (most reliable) ──
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    const products: any[] = [];

    for (const script of scripts) {
      try {
        const raw = script.textContent || '{}';
        const data = JSON.parse(raw);
        collectProducts(data, products);
      } catch { /* skip malformed JSON */ }
    }

    if (products.length > 0) {
      // Pick the most complete product
      products.sort((a, b) => completeness(b) - completeness(a));
      const p = products[0];

      result.name = p.name || null;
      result.sku = p.sku || p.mpn || p.gtin13 || null;
      result.brand = typeof p.brand === 'string' ? p.brand : p.brand?.name || null;
      result.imageUrl = Array.isArray(p.image) ? p.image[0] : (p.image || null);

      const offer = normalizeOffer(p.offers);
      if (offer) {
        result.price = offer.price?.toString() || offer.lowPrice?.toString() || null;
        result.priceCurrency = offer.priceCurrency || null;
        const avail = (offer.availability || '').toLowerCase();
        result.availability =
          avail.includes('instock') || avail.includes('in_stock') ? 'in_stock' :
          avail.includes('outofstock') || avail.includes('soldout') || avail.includes('discontinued') ? 'out_of_stock' :
          'unknown';
      }
    }

    // ── 2. Microdata fallback ──
    if (!result.name) {
      const mdProduct = document.querySelector('[itemtype*="schema.org/Product"]');
      if (mdProduct) {
        const nameEl = mdProduct.querySelector('[itemprop="name"]');
        if (nameEl) result.name = nameEl.textContent?.trim() || null;

        const priceEl = mdProduct.querySelector('[itemprop="price"]');
        if (priceEl) result.price = priceEl.getAttribute('content') || priceEl.textContent?.trim() || null;

        const currEl = mdProduct.querySelector('[itemprop="priceCurrency"]');
        if (currEl) result.priceCurrency = currEl.getAttribute('content') || currEl.textContent?.trim() || null;

        const availEl = mdProduct.querySelector('[itemprop="availability"]');
        if (availEl) {
          const href = (availEl.getAttribute('href') || availEl.getAttribute('content') || availEl.textContent || '').toLowerCase();
          result.availability =
            href.includes('instock') ? 'in_stock' :
            href.includes('outofstock') || href.includes('soldout') ? 'out_of_stock' :
            'unknown';
        }
      }
    }

    // ── 3. Open Graph meta tags ──
    if (!result.name) {
      const ogTitle = document.querySelector('meta[property="og:title"]');
      if (ogTitle) result.name = ogTitle.getAttribute('content') || null;
    }
    if (!result.price) {
      const ogPrice = document.querySelector('meta[property="product:price:amount"], meta[property="og:price:amount"]');
      if (ogPrice) result.price = ogPrice.getAttribute('content') || null;
      const ogCurrency = document.querySelector('meta[property="product:price:currency"], meta[property="og:price:currency"]');
      if (ogCurrency) result.priceCurrency = ogCurrency.getAttribute('content') || null;
    }
    if (!result.imageUrl) {
      const ogImage = document.querySelector('meta[property="og:image"]');
      if (ogImage) result.imageUrl = ogImage.getAttribute('content') || null;
    }

    // ── 4. DOM heuristics (last resort) ──
    if (!result.price) {
      // Try price-tagged elements
      const priceSelectors = [
        '[class*="price"]:not([class*="compare"])', '[class*="Price"]:not([class*="Compare"])',
        '[class*="money"]', '[class*="Money"]',
        '[data-price]', '#price', '.product-price',
      ];
      for (const sel of priceSelectors) {
        try {
          const el = document.querySelector(sel);
          const text = el?.textContent?.trim();
          if (text && text.length < 30) {
            const match = text.match(/[\$€£¥][\d,]+(?:\.\d{2})?/);
            if (match) { result.price = match[0]; break; }
          }
        } catch { /* skip */ }
      }
    }

    if (!result.name) {
      // Try <h1> on product pages
      const h1 = document.querySelector('h1');
      if (h1 && h1.textContent && h1.textContent.trim().length > 3 && h1.textContent.trim().length < 200) {
        result.name = h1.textContent.trim();
      }
    }

    // Check button text for availability if still unknown
    if (result.availability === 'unknown') {
      const buttons = document.querySelectorAll('button, [role="button"], input[type="submit"]');
      for (const btn of buttons) {
        const text = (btn.textContent || '').toLowerCase();
        if (text.includes('add to cart') || text.includes('add to bag') || text.includes('add to basket')) {
          result.availability = 'in_stock';
          break;
        }
        if (text.includes('sold out') || text.includes('out of stock') || text.includes('notify me')) {
          result.availability = 'out_of_stock';
          break;
        }
      }
    }

    // ── Confidence score ──
    let score = 0;
    if (result.name) score += 0.35;
    if (result.price) score += 0.35;
    if (result.availability !== 'unknown') score += 0.2;
    if (result.brand) score += 0.05;
    if (result.sku) score += 0.05;
    result.confidence = score;

  } catch (e) {
    // Return empty result on catastrophic failure
  }

  return result;

  // ── Internal helpers (must be inside the function for chrome.scripting) ──

  function collectProducts(data: any, out: any[]): void {
    if (!data || typeof data !== 'object') return;
    const type = data['@type'];
    const isProduct = type === 'Product' || (Array.isArray(type) && type.includes('Product'));
    if (isProduct) { out.push(data); return; }
    if (data['@graph'] && Array.isArray(data['@graph'])) {
      for (const item of data['@graph']) collectProducts(item, out);
    }
    if (Array.isArray(data)) {
      for (const item of data) collectProducts(item, out);
    }
  }

  function completeness(p: any): number {
    let s = 0;
    if (p.name) s++;
    if (p.offers) s++;
    if (p.offers?.price || p.offers?.lowPrice) s++;
    if (p.offers?.availability) s++;
    if (p.sku || p.mpn) s++;
    return s;
  }

  function normalizeOffer(offers: any): any | null {
    if (!offers) return null;
    if (Array.isArray(offers)) return offers[0] || null;
    // AggregateOffer
    if (offers['@type'] === 'AggregateOffer') {
      return {
        price: offers.lowPrice || offers.highPrice,
        priceCurrency: offers.priceCurrency,
        availability: offers.availability || (offers.offers?.[0]?.availability),
      };
    }
    return offers;
  }
}

/**
 * Extract product data from raw HTML string (no tab/DOM needed).
 * Uses regex to pull JSON-LD, OG meta tags, and microdata from HTML source.
 * Ideal for use with fetch() to avoid opening browser tabs.
 */
export function extractStructuredDataFromHtml(html: string): ExtractedProductData {
  const result: ExtractedProductData = {
    name: null,
    price: null,
    priceCurrency: null,
    availability: 'unknown',
    sku: null,
    brand: null,
    imageUrl: null,
    confidence: 0,
  };

  try {
    // ── 1. JSON-LD ──
    const jsonLdRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    const products: any[] = [];
    let match: RegExpExecArray | null;

    while ((match = jsonLdRegex.exec(html)) !== null) {
      try {
        const data = JSON.parse(match[1]);
        collectProductsFromJson(data, products);
      } catch { /* skip malformed JSON */ }
    }

    if (products.length > 0) {
      products.sort((a, b) => jsonCompleteness(b) - jsonCompleteness(a));
      const p = products[0];

      result.name = p.name || null;
      result.sku = p.sku || p.mpn || p.gtin13 || null;
      result.brand = typeof p.brand === 'string' ? p.brand : p.brand?.name || null;
      result.imageUrl = Array.isArray(p.image) ? p.image[0] : (p.image || null);

      const offer = normalizeOfferJson(p.offers);
      if (offer) {
        result.price = offer.price?.toString() || offer.lowPrice?.toString() || null;
        result.priceCurrency = offer.priceCurrency || null;
        const avail = (offer.availability || '').toLowerCase();
        result.availability =
          avail.includes('instock') || avail.includes('in_stock') ? 'in_stock' :
          avail.includes('outofstock') || avail.includes('soldout') || avail.includes('discontinued') ? 'out_of_stock' :
          'unknown';
      }
    }

    // ── 2. Open Graph meta tags ──
    if (!result.name) {
      const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
        || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
      if (ogTitle) result.name = ogTitle[1];
    }
    if (!result.price) {
      const ogPrice = html.match(/<meta[^>]+property=["'](?:product|og):price:amount["'][^>]+content=["']([^"']+)["']/i)
        || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["'](?:product|og):price:amount["']/i);
      if (ogPrice) result.price = ogPrice[1];
      const ogCurrency = html.match(/<meta[^>]+property=["'](?:product|og):price:currency["'][^>]+content=["']([^"']+)["']/i)
        || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["'](?:product|og):price:currency["']/i);
      if (ogCurrency) result.priceCurrency = ogCurrency[1];
    }
    if (!result.imageUrl) {
      const ogImage = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
        || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
      if (ogImage) result.imageUrl = ogImage[1];
    }

    // ── 3. Microdata fallback ──
    if (!result.name) {
      const nameMatch = html.match(/<[^>]+itemprop=["']name["'][^>]*>([^<]+)</i);
      if (nameMatch) result.name = nameMatch[1].trim();
    }
    if (!result.price) {
      const priceMatch = html.match(/<[^>]+itemprop=["']price["'][^>]*content=["']([^"']+)["']/i)
        || html.match(/<[^>]+itemprop=["']price["'][^>]*>([^<]+)</i);
      if (priceMatch) result.price = priceMatch[1].trim();
    }

    // ── 4. Title tag fallback ──
    if (!result.name) {
      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      if (titleMatch) result.name = titleMatch[1].trim();
    }

    // ── 5. Price heuristic from HTML ──
    if (!result.price) {
      const priceHeuristic = html.match(/class=["'][^"']*price[^"']*["'][^>]*>[^<]*?([\$€£¥][\d,]+(?:\.\d{2})?)/i);
      if (priceHeuristic) result.price = priceHeuristic[1];
    }

    // ── 6. Availability heuristic ──
    if (result.availability === 'unknown') {
      const lowerHtml = html.toLowerCase();
      if (lowerHtml.includes('add to cart') || lowerHtml.includes('add to bag') || lowerHtml.includes('add to basket')) {
        result.availability = 'in_stock';
      } else if (lowerHtml.includes('sold out') || lowerHtml.includes('out of stock') || lowerHtml.includes('notify me when')) {
        result.availability = 'out_of_stock';
      }
    }

    // ── Confidence score ──
    let score = 0;
    if (result.name) score += 0.35;
    if (result.price) score += 0.35;
    if (result.availability !== 'unknown') score += 0.2;
    if (result.brand) score += 0.05;
    if (result.sku) score += 0.05;
    result.confidence = score;

  } catch {
    // Return empty result on catastrophic failure
  }

  return result;
}

// ── Helpers for HTML-based extraction ──

function collectProductsFromJson(data: any, out: any[]): void {
  if (!data || typeof data !== 'object') return;
  const type = data['@type'];
  const isProduct = type === 'Product' || (Array.isArray(type) && type.includes('Product'));
  if (isProduct) { out.push(data); return; }
  if (data['@graph'] && Array.isArray(data['@graph'])) {
    for (const item of data['@graph']) collectProductsFromJson(item, out);
  }
  if (Array.isArray(data)) {
    for (const item of data) collectProductsFromJson(item, out);
  }
}

function jsonCompleteness(p: any): number {
  let s = 0;
  if (p.name) s++;
  if (p.offers) s++;
  if (p.offers?.price || p.offers?.lowPrice) s++;
  if (p.offers?.availability) s++;
  if (p.sku || p.mpn) s++;
  return s;
}

function normalizeOfferJson(offers: any): any | null {
  if (!offers) return null;
  if (Array.isArray(offers)) return offers[0] || null;
  if (offers['@type'] === 'AggregateOffer') {
    return {
      price: offers.lowPrice || offers.highPrice,
      priceCurrency: offers.priceCurrency,
      availability: offers.availability || (offers.offers?.[0]?.availability),
    };
  }
  return offers;
}

/**
 * Run the extractor in a background tab via chrome.scripting.
 */
export async function extractStructuredData(tabId: number): Promise<ExtractedProductData> {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: extractProductFromPageFn,
    });

    if (results && results[0]?.result) {
      return results[0].result as ExtractedProductData;
    }
  } catch (e) {
    console.warn(`[PhiaBuy StructuredData] Extraction failed for tab ${tabId}:`, e);
  }

  return { ...EMPTY_RESULT };
}
