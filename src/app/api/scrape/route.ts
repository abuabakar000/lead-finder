import { NextRequest, NextResponse } from "next/server";

export interface Lead {
  id: string;
  name: string;
  phone: string | null;
  website: string | null;
  hasWebsite: boolean;
  rating: number | null;
  reviewsCount: number;
  address: string | null;
  email: string | null;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { profession, city, region = "all", provider = "demo" } = body;

    if (!profession || !city) {
      return NextResponse.json(
        { error: "Profession and City selection is required" },
        { status: 400 }
      );
    }

    // 1. Generate Sub-queries based on target region
    let subQueries: string[] = [];
    if (region === "all") {
      subQueries = [
        `${profession} in North ${city}`,
        `${profession} in South ${city}`,
        `${profession} in East ${city}`,
        `${profession} in West ${city}`,
        `${profession} in Central ${city}`
      ];
    } else {
      subQueries = [
        `${profession} in ${region} ${city}`
      ];
    }

    // Set maximum scan threshold (500 leads max to capture all subregions in Deep Scan)
    const limit = 500;
    const limitPerQuery = Math.max(20, Math.ceil(limit / subQueries.length));
    let rawLeads: Lead[] = [];

    // 2. Fetch leads from selected provider
    if (provider === "demo") {
      // Simulate network latency for subqueries
      const latency = region === "all" ? 2000 : 1200;
      await new Promise((resolve) => setTimeout(resolve, latency));

      for (const q of subQueries) {
        rawLeads.push(...generateMockLeads(q, limitPerQuery));
      }
    } else if (provider === "google") {
      const customGoogleKey = request.headers.get("x-google-key");
      const googleApiKey = customGoogleKey || process.env.GOOGLE_PLACES_API_KEY;

      if (!googleApiKey) {
        return NextResponse.json(
          { error: "Google Places API Key is missing. Please configure it in Settings." },
          { status: 400 }
        );
      }
      
      const results = await Promise.all(
        subQueries.map((q) => 
          fetchFromGooglePlaces(q, limitPerQuery, googleApiKey).catch((err) => {
            console.error(`Google fetch error for query "${q}":`, err);
            return [] as Lead[];
          })
        )
      );
      rawLeads = results.flat();
    } else if (provider === "outscraper") {
      const customOutscraperKey = request.headers.get("x-outscraper-key");
      const outscraperApiKey = customOutscraperKey || process.env.OUTSCRAPER_API_KEY;

      if (!outscraperApiKey) {
        return NextResponse.json(
          { error: "Outscraper API Key is missing. Please configure it in Settings." },
          { status: 400 }
        );
      }

      const results = await Promise.all(
        subQueries.map((q) => 
          fetchFromOutscraper(q, limitPerQuery, outscraperApiKey).catch((err) => {
            console.error(`Outscraper fetch error for query "${q}":`, err);
            return [] as Lead[];
          })
        )
      );
      rawLeads = results.flat();
    } else {
      return NextResponse.json(
        { error: `Unknown provider: ${provider}` },
        { status: 400 }
      );
    }

    // 3. Strict De-duplication Logic
    const uniqueLeadsMap = new Map<string, Lead>();
    
    for (const lead of rawLeads) {
      if (uniqueLeadsMap.has(lead.id)) {
        continue;
      }

      if (lead.phone) {
        const cleanPhone = lead.phone.replace(/\D/g, "");
        if (cleanPhone) {
          let isPhoneDuplicate = false;
          for (const existingLead of uniqueLeadsMap.values()) {
            if (existingLead.phone) {
              const existingCleanPhone = existingLead.phone.replace(/\D/g, "");
              if (existingCleanPhone === cleanPhone) {
                isPhoneDuplicate = true;
                break;
              }
            }
          }
          if (isPhoneDuplicate) {
            continue;
          }
        }
      }

      uniqueLeadsMap.set(lead.id, lead);
    }

    let finalLeads = Array.from(uniqueLeadsMap.values());

    // Sort: prioritize businesses with NO website first, then by reviews ascending
    finalLeads.sort((a, b) => {
      if (a.hasWebsite !== b.hasWebsite) {
        return a.hasWebsite ? 1 : -1;
      }
      return a.reviewsCount - b.reviewsCount;
    });

    // Slice to the limit
    const slicedLeads = finalLeads.slice(0, limit);

    // 4. Server-Side Email Crawling (for non-mock data)
    if (provider !== "demo") {
      await crawlEmailsInBatches(slicedLeads, 15);
    }

    return NextResponse.json({ 
      success: true, 
      leads: slicedLeads,
      scannedSubQueries: subQueries 
    });
  } catch (error: any) {
    console.error("Scraping error:", error);
    return NextResponse.json(
      { error: error.message || "An unexpected error occurred during scraping" },
      { status: 500 }
    );
  }
}

// --- Email Website Crawler Helpers ---
async function extractEmailsFromWebsite(url: string): Promise<string | null> {
  try {
    let targetUrl = url.trim();
    if (!/^https?:\/\//i.test(targetUrl)) {
      targetUrl = `https://${targetUrl}`;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    const response = await fetch(targetUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.5"
      }
    });

    clearTimeout(timeoutId);

    if (!response.ok) return null;
    const html = await response.text();

    const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
    const matches = html.match(emailRegex) || [];

    const uniqueEmails = Array.from(new Set(matches.map((e) => e.toLowerCase())))
      .filter((email) => {
        const ext = email.split(".").pop();
        return ext && !["png", "jpg", "jpeg", "gif", "svg", "webp", "pdf", "css", "js", "woff", "woff2", "ico"].includes(ext);
      });

    return uniqueEmails.length > 0 ? uniqueEmails.join(", ") : null;
  } catch (e) {
    return null;
  }
}

async function crawlEmailsInBatches(leads: Lead[], batchSize = 15) {
  for (let i = 0; i < leads.length; i += batchSize) {
    const batch = leads.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (lead) => {
        if (lead.website) {
          lead.email = await extractEmailsFromWebsite(lead.website);
        } else {
          lead.email = null;
        }
      })
    );
  }
}

// --- Google Places API v1 Implementation ---
async function fetchFromGooglePlaces(query: string, limit: number, apiKey: string): Promise<Lead[]> {
  const leads: Lead[] = [];
  let pageToken: string | null = null;
  let fetchedCount = 0;
  const maxPageSize = 20;

  do {
    const remaining = limit - fetchedCount;
    const pageSize = Math.min(remaining, maxPageSize);

    const url = "https://places.googleapis.com/v1/places:searchText";
    const requestBody: any = {
      textQuery: query,
      pageSize: pageSize,
    };

    if (pageToken) {
      requestBody.pageToken = pageToken;
    }

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "places.id,places.displayName,places.websiteUri,places.nationalPhoneNumber,places.rating,places.userRatingCount,places.formattedAddress,nextPageToken",
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const errorMessage = errorData.error?.message || `Google Places API returned status ${response.status}`;
      throw new Error(errorMessage);
    }

    const data = await response.json();
    const places = data.places || [];

    for (const place of places) {
      leads.push({
        id: place.id,
        name: place.displayName?.text || "Unknown Name",
        phone: place.nationalPhoneNumber || null,
        website: place.websiteUri || null,
        hasWebsite: !!place.websiteUri,
        rating: place.rating || null,
        reviewsCount: place.userRatingCount || 0,
        address: place.formattedAddress || null,
        email: null
      });
    }

    fetchedCount += places.length;
    pageToken = data.nextPageToken || null;
  } while (pageToken && fetchedCount < limit && fetchedCount > 0);

  return leads.slice(0, limit);
}

// --- Outscraper API Implementation ---
async function fetchFromOutscraper(query: string, limit: number, apiKey: string): Promise<Lead[]> {
  const url = `https://api.outscraper.cloud/google-maps-search?query=${encodeURIComponent(query)}&limit=${limit}&async=false`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      "X-API-KEY": apiKey,
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const errorMessage = errorData.message || `Outscraper API returned status ${response.status}`;
    throw new Error(errorMessage);
  }

  const responseData = await response.json();
  const rawResults = Array.isArray(responseData) 
    ? (Array.isArray(responseData[0]) ? responseData.flat() : responseData)
    : [];

  return rawResults.map((item: any, index: number) => {
    const website = item.site || null;
    return {
      id: item.place_id || item.google_id || `outscraper-${index}`,
      name: item.name || "Unknown Name",
      phone: item.phone || null,
      website: website,
      hasWebsite: !!website,
      rating: typeof item.rating === "number" ? item.rating : null,
      reviewsCount: typeof item.reviews === "number" ? item.reviews : 0,
      address: item.full_address || null,
      email: null
    };
  });
}

// --- Demo Mode Mock Lead Generator ---
function generateMockLeads(query: string, limit: number): Lead[] {
  const lowerQuery = query.toLowerCase();
  
  // Detect cardinal directions in the mock query to customize output addresses
  let subRegion = "";
  if (lowerQuery.includes("north ")) subRegion = "North";
  else if (lowerQuery.includes("south ")) subRegion = "South";
  else if (lowerQuery.includes("east ")) subRegion = "East";
  else if (lowerQuery.includes("west ")) subRegion = "West";
  else if (lowerQuery.includes("central ")) subRegion = "Central";

  let niche = "Business";
  if (lowerQuery.includes("plumber")) niche = "Plumber";
  else if (lowerQuery.includes("dentist")) niche = "Dentist";
  else if (lowerQuery.includes("hvac")) niche = "HVAC";
  else if (lowerQuery.includes("fencer") || lowerQuery.includes("fence")) niche = "Fencing Contractor";
  else if (lowerQuery.includes("doctor") || lowerQuery.includes("clinic")) niche = "Clinic";
  else if (lowerQuery.includes("restaurant") || lowerQuery.includes("food") || lowerQuery.includes("cafe")) niche = "Restaurant";
  else if (lowerQuery.includes("roof") || lowerQuery.includes("construct")) niche = "Roofer";
  else if (lowerQuery.includes("clean")) niche = "Cleaning Service";
  else if (lowerQuery.includes("gym") || lowerQuery.includes("fit")) niche = "Fitness Gym";

  const firstNames = ["Apex", "Summit", "Reliable", "Green Valley", "Pinnacle", "Vanguard", "Metro", "Choice", "Signature", "Elite", "Pro", "Star", "Quality", "Lakeside", "Priority", "Express", "Beacon", "Modern"];
  const structures = ["Services", "Group", "Solutions", "Pros", "Co.", "Partners", "Hub", "Specialists", "Team", "Experts"];

  // Dynamically extract city name from search query
  let city = "Austin";
  const matchCity = query.match(/in\s+(?:North\s+|South\s+|East\s+|West\s+|Central\s+)?(.+)/i);
  if (matchCity) {
    city = matchCity[1].trim();
  }

  // Set province/state code based on city name or default values
  const isCanadianCity = city.toLowerCase() === "regina" || city.toLowerCase() === "saskatoon" || city.toLowerCase() === "weyburn";
  const stateCode = isCanadianCity ? "SK" : "TX";
  const postalCodeFormat = isCanadianCity ? "S4P 3Y2" : "78701";


  const mockLeads: Lead[] = [];

  for (let i = 0; i < limit; i++) {
    const namePrefix = firstNames[Math.floor(Math.random() * firstNames.length)];
    const nameSuffix = structures[Math.floor(Math.random() * structures.length)];
    const nameRegion = (subRegion && Math.random() > 0.6) ? ` ${subRegion}` : "";
    const businessName = `${namePrefix} ${niche}${nameRegion} ${nameSuffix}`;

    const hasWebsite = Math.random() > 0.45;
    const cleanNicheName = niche.toLowerCase().replace(" ", "");
    const cleanPrefixName = namePrefix.toLowerCase().replace(" ", "").replace("'", "");
    const website = hasWebsite ? `https://www.${cleanPrefixName}${cleanNicheName}.com` : null;

    const isLowReviews = Math.random() > 0.70;
    const reviewsCount = isLowReviews 
      ? Math.floor(Math.random() * 14) + 1 
      : Math.floor(Math.random() * 450) + 15;

    const rating = Math.round((Math.random() * 1.8 + 3.2) * 10) / 10;

    const areaCode = isCanadianCity ? 306 : Math.floor(Math.random() * 800) + 200;
    const prefix = Math.floor(Math.random() * 900) + 100;
    const line = Math.floor(Math.random() * 9000) + 1000;
    const phone = `+1 (${areaCode}) ${prefix}-${line}`;

    const stNames = ["Broad St", "Albert St", "Victoria Ave", "Saskatchewan Dr", "Dewdney Ave", "Arcola Ave", "College Ave", "Wascana Pkwy", "Lewvan Dr", "Ring Rd"];
    const streetNumber = Math.floor(Math.random() * 4500) + 100;
    const streetName = stNames[Math.floor(Math.random() * stNames.length)];
    
    const regionString = subRegion ? `${subRegion} ` : "";
    const address = `${streetNumber} ${streetName}, ${regionString}${city}, ${stateCode} ${postalCodeFormat}`;

    const cleanNameId = businessName.toLowerCase().replace(/[^a-z0-9]/g, "");
    const id = `mock-lead-${cleanNameId}`;

    let email: string | null = null;
    if (hasWebsite && website) {
      const domain = `${cleanPrefixName}${cleanNicheName}.com`;
      const prefixMail = Math.random() > 0.35 ? "info" : "contact";
      email = `${prefixMail}@${domain}`;
    }

    mockLeads.push({
      id,
      name: businessName,
      phone,
      website,
      hasWebsite,
      rating,
      reviewsCount,
      address,
      email,
    });
  }

  return mockLeads;
}
