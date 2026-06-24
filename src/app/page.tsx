"use client";

import { useState, useEffect } from "react";
import { 
  Search, 
  Settings, 
  Download, 
  Globe, 
  Phone, 
  MapPin, 
  Star, 
  AlertTriangle, 
  CheckCircle, 
  RefreshCw, 
  X, 
  Sparkles,
  Info,
  ExternalLink
} from "lucide-react";

interface Lead {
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

export default function Home() {
  // Search & Settings State
  const [profession, setProfession] = useState("Dentists");
  const [city, setCity] = useState("Regina");
  const [region, setRegion] = useState("all");
  const [provider, setProvider] = useState<"demo" | "google" | "outscraper">("demo");
  
  const [googleKey, setGoogleKey] = useState("");
  const [outscraperKey, setOutscraperKey] = useState("");
  const [showSettings, setShowSettings] = useState(false);

  // Data & Status State
  const [leads, setLeads] = useState<Lead[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [progressStep, setProgressStep] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Copy Feedback State
  const [copiedLeadId, setCopiedLeadId] = useState<string | null>(null);

  // Checkbox Filters State
  const [filterSearch, setFilterSearch] = useState("");
  const [filterNoWebsite, setFilterNoWebsite] = useState(false);
  const [filterHasPhone, setFilterHasPhone] = useState(false);
  const [filterLowReviews, setFilterLowReviews] = useState(false);
  const [filterLowRating, setFilterLowRating] = useState(false);
  const [maxReviews, setMaxReviews] = useState<number>(15);
  const [maxRating, setMaxRating] = useState<number>(4.0);

  // Load API keys from localStorage on mount
  useEffect(() => {
    const savedGoogleKey = localStorage.getItem("leadfinder_google_key") || "";
    const savedOutscraperKey = localStorage.getItem("leadfinder_outscraper_key") || "";
    setGoogleKey(savedGoogleKey);
    setOutscraperKey(savedOutscraperKey);
  }, []);

  // Save API keys to localStorage
  const saveKeys = () => {
    localStorage.setItem("leadfinder_google_key", googleKey);
    localStorage.setItem("leadfinder_outscraper_key", outscraperKey);
    setShowSettings(false);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!city.trim()) return;

    setIsLoading(true);
    setError(null);
    setLeads([]);
    setProgressStep("Initializing scraper connection...");

    try {
      const steps = region === "all" ? [
        `Parsing target city: ${city}...`,
        `Query 1/5: Scanning North ${city}...`,
        `Query 2/5: Scanning South ${city}...`,
        `Query 3/5: Scanning East ${city}...`,
        `Query 4/5: Scanning West ${city}...`,
        `Query 5/5: Scanning Central ${city}...`,
        `Consolidating sub-regional listings...`,
        `Running strict de-duplication checks...`,
        `Crawling emails from business websites...`,
        `Sorting highest quality target leads...`
      ] : [
        `Initializing scan for ${profession} in ${region} ${city}...`,
        `Querying Maps listings in ${region} ${city}...`,
        `Analyzing website URLs...`,
        `Crawling contact emails from business sites...`,
        `Normalizing details...`
      ];

      let stepIdx = 0;
      const interval = setInterval(() => {
        if (stepIdx < steps.length) {
          setProgressStep(steps[stepIdx]);
          stepIdx++;
        }
      }, 500);

      const response = await fetch("/api/scrape", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-google-key": googleKey,
          "x-outscraper-key": outscraperKey,
        },
        body: JSON.stringify({ profession, city, region, provider }),
      });

      clearInterval(interval);

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to retrieve leads");
      }

      setLeads(data.leads || []);
    } catch (err: any) {
      console.error(err);
      setError(err.message || "An unexpected error occurred. Please try again.");
    } finally {
      setIsLoading(false);
      setProgressStep("");
    }
  };

  // Filtered Leads computation based on checkbox toggles
  const filteredLeads = leads.filter((lead) => {
    const matchesSearch = 
      lead.name.toLowerCase().includes(filterSearch.toLowerCase()) || 
      (lead.address && lead.address.toLowerCase().includes(filterSearch.toLowerCase())) ||
      (lead.phone && lead.phone.includes(filterSearch));

    const matchesNoWebsite = !filterNoWebsite || !lead.hasWebsite;
    const matchesHasPhone = !filterHasPhone || !!lead.phone;
    const matchesLowReviews = !filterLowReviews || lead.reviewsCount < maxReviews;
    const matchesLowRating = !filterLowRating || (lead.rating !== null && lead.rating < maxRating);

    return matchesSearch && matchesNoWebsite && matchesHasPhone && matchesLowReviews && matchesLowRating;
  });

  // Calculate Metrics
  const totalLeads = leads.length;
  const noWebsiteCount = leads.filter((l) => !l.hasWebsite).length;
  const lowReviewsCount = leads.filter((l) => l.reviewsCount < maxReviews).length;
  const averageRating = totalLeads 
    ? (leads.reduce((acc, curr) => acc + (curr.rating || 0), 0) / leads.filter(l => l.rating !== null).length).toFixed(1)
    : "0.0";

  // Google Maps Embed Code Generator
  const getEmbedUrl = (lead: Lead) => {
    if (googleKey) {
      return `https://www.google.com/maps/embed/v1/place?key=${googleKey}&q=place_id:${lead.id}`;
    }
    return `https://maps.google.com/maps?q=${encodeURIComponent(lead.name + ", " + (lead.address || ""))}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
  };

  const getIframeString = (lead: Lead) => {
    const embedUrl = getEmbedUrl(lead);
    return `<iframe src="${embedUrl}" width="600" height="450" style="border:0;" allowfullscreen="" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`;
  };

  const handleCopyEmbed = (lead: Lead) => {
    const iframeCode = getIframeString(lead);
    navigator.clipboard.writeText(iframeCode).then(() => {
      setCopiedLeadId(lead.id);
      setTimeout(() => {
        setCopiedLeadId(null);
      }, 2000);
    }).catch((err) => {
      console.error("Could not copy embed iframe:", err);
    });
  };

  // CSV Export utility
  const exportToCSV = () => {
    if (filteredLeads.length === 0) return;

    const headers = ["Index", "ID", "Name", "Phone", "Email", "Website", "Has Website", "Rating", "Review Count", "Address", "Map Embed HTML"];
    const rows = filteredLeads.map((l, index) => [
      index + 1,
      l.id,
      `"${l.name.replace(/"/g, '""')}"`,
      l.phone || "",
      l.email || "",
      l.website || "",
      l.hasWebsite ? "YES" : "NO",
      l.rating || "",
      l.reviewsCount,
      `"${(l.address || "").replace(/"/g, '""')}"`,
      `"${getIframeString(l).replace(/"/g, '""')}"`
    ]);

    const csvContent = 
      "data:text/csv;charset=utf-8," + 
      [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    
    // Clean filename based on search query
    const cleanFilename = `${profession.toLowerCase()}_in_${city.toLowerCase().replace(/[^a-z0-9]/gi, "_")}_${region.toLowerCase()}`;
    link.setAttribute("download", `leads_${cleanFilename}.csv`);
    
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col antialiased">
      {/* Top Navigation */}
      <header className="border-b border-zinc-800 bg-zinc-900/50 backdrop-blur-md sticky top-0 z-30 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="bg-indigo-600 p-2 rounded-lg text-white shadow-lg shadow-indigo-600/30 flex items-center justify-center">
            <Sparkles className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <h1 className="font-bold text-xl tracking-tight bg-gradient-to-r from-white via-zinc-200 to-zinc-400 bg-clip-text text-transparent">
              LeadFinder <span className="text-xs bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 px-2 py-0.5 rounded-full ml-1">v1.6</span>
            </h1>
            <p className="text-xs text-zinc-400 hidden sm:block">Find maps leads with missing websites and low reviews in seconds</p>
          </div>
        </div>

        <button
          onClick={() => setShowSettings(true)}
          className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-all text-sm font-medium border border-zinc-700"
        >
          <Settings className="w-4 h-4" />
          <span>API Keys</span>
        </button>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto p-6 md:p-8 space-y-8">
        
        {/* Main Search Panel - Spinner Selectors replacement */}
        <section className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 md:p-8 relative overflow-hidden shadow-2xl">
          {/* Decorative ambient light */}
          <div className="absolute top-0 right-1/4 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl -translate-y-1/2 pointer-events-none" />
          <div className="absolute bottom-0 left-1/3 w-60 h-60 bg-emerald-500/5 rounded-full blur-3xl translate-y-1/2 pointer-events-none" />

          <div className="relative w-full">
            <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white mb-2">
              Generate Highly Qualified Leads
            </h2>
            <p className="text-zinc-400 mb-6 text-sm md:text-base">
              Select your target profession dropdown and type in any city name below to scrape leads.
            </p>

            <form onSubmit={handleSearch} className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 w-full">
                {/* Niche Spinner */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-zinc-450 uppercase tracking-widest">
                    Profession (Niche)
                  </label>
                  <select
                    value={profession}
                    onChange={(e) => setProfession(e.target.value)}
                    className="w-full px-3.5 py-3.5 bg-zinc-950 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 text-zinc-200 text-sm cursor-pointer transition-all hover:border-zinc-700"
                  >
                    <option value="Dentists">Dentists</option>
                    <option value="Plumbers">Plumbers</option>
                    <option value="HVAC">HVAC Contractors</option>
                    <option value="Fencers">Fencing Contractors</option>
                    <option value="Roofers">Roofers</option>
                  </select>
                </div>

                {/* City Freeform Text Input - Replaced city select */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-zinc-455 uppercase tracking-widest">
                    City (Location)
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Type city name, e.g. Regina"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3.5 py-3.5 bg-zinc-950 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 text-zinc-200 text-sm hover:border-zinc-700 transition-all placeholder-zinc-650 font-semibold"
                  />
                </div>

                {/* Target Area Region Spinner */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-zinc-455 uppercase tracking-widest">
                    Target Area
                  </label>
                  <select
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="w-full px-3.5 py-3.5 bg-zinc-950 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 text-zinc-200 text-sm cursor-pointer transition-all hover:border-zinc-700"
                  >
                    <option value="all">All (Deep Scan)</option>
                    <option value="North">North Region</option>
                    <option value="South">South Region</option>
                    <option value="East">East Region</option>
                    <option value="West">West Region</option>
                    <option value="Central">Central Region</option>
                  </select>
                </div>

                {/* Provider Dropdown */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-zinc-455 uppercase tracking-widest">
                    API Provider
                  </label>
                  <select
                    value={provider}
                    onChange={(e) => setProvider(e.target.value as any)}
                    className="w-full px-3.5 py-3.5 bg-zinc-950 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 text-zinc-200 text-sm cursor-pointer transition-all hover:border-zinc-700"
                  >
                    <option value="demo">Demo (Free Sandbox)</option>
                    <option value="google">Google Places API</option>
                    <option value="outscraper">Outscraper API</option>
                  </select>
                </div>
              </div>

              {/* Action Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-zinc-800/60">
                <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                  <Info className="w-3.5 h-3.5 text-zinc-450 shrink-0" />
                  <span>
                    {region === "all" 
                      ? `Deep Scan enabled: Scanning 5 zones in ${city} (North, South, East, West, Central) and de-duplicating.`
                      : `Target scan: Scanning only the ${region} region of ${city}.`
                    }
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full sm:w-auto px-7 py-3.5 bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-700/50 disabled:cursor-not-allowed text-white font-semibold rounded-xl transition-all flex items-center justify-center gap-2 hover:shadow-lg hover:shadow-indigo-600/20 text-sm"
                >
                  {isLoading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>{region === "all" ? "Deep Scanning..." : "Scraping..."}</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4" />
                      <span>Find Target Leads</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* Loading Progress State */}
        {isLoading && (
          <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-8 flex flex-col items-center justify-center text-center space-y-4 animate-pulse">
            <RefreshCw className="w-8 h-8 text-indigo-500 animate-spin" />
            <div>
              <p className="text-lg font-semibold text-zinc-200">
                {region === "all" ? "Executing Sub-regional Deep Scan" : "Retrieving Lead Opportunities"}
              </p>
              <p className="text-sm text-indigo-400 mt-1.5 font-mono">{progressStep}</p>
            </div>
            <div className="w-full max-w-md bg-zinc-800 rounded-full h-1.5 overflow-hidden">
              <div className="bg-indigo-600 h-full w-2/3 animate-infinite-shimmer rounded-full" />
            </div>
            <p className="text-[11px] text-zinc-550 max-w-sm mt-1">
              Scanning all result pages until maps listings run out. Duplicates are filtered instantly.
            </p>
          </div>
        )}

        {/* Error Alert Box */}
        {error && (
          <div className="bg-red-950/30 border border-red-800/50 rounded-xl p-4 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-semibold text-red-400 text-sm">Error fetching leads</h4>
              <p className="text-zinc-300 text-xs mt-1">{error}</p>
            </div>
          </div>
        )}

        {/* Lead Metrics Panel */}
        {totalLeads > 0 && !isLoading && (
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-zinc-900 border border-zinc-800 p-5 rounded-2xl glow-card">
              <p className="text-xs text-zinc-400 uppercase font-semibold tracking-wider">Total Scanned</p>
              <p className="text-2xl md:text-3xl font-extrabold text-white mt-1.5">{totalLeads}</p>
              <p className="text-xs text-zinc-500 mt-1">Unique businesses mapped</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 p-5 rounded-2xl glow-card relative overflow-hidden">
              <div className="absolute top-0 right-0 w-1.5 h-full bg-emerald-500" />
              <p className="text-xs text-zinc-400 uppercase font-semibold tracking-wider flex items-center gap-1.5">
                No Website 
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              </p>
              <p className="text-2xl md:text-3xl font-extrabold text-emerald-400 mt-1.5">{noWebsiteCount}</p>
              <p className="text-xs text-zinc-500 mt-1">
                {((noWebsiteCount / totalLeads) * 100).toFixed(0)}% of total - High Opportunity
              </p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 p-5 rounded-2xl glow-card relative overflow-hidden">
              <div className="absolute top-0 right-0 w-1.5 h-full bg-amber-500" />
              <p className="text-xs text-zinc-400 uppercase font-semibold tracking-wider">Low Reviews (&lt;{maxReviews})</p>
              <p className="text-2xl md:text-3xl font-extrabold text-amber-400 mt-1.5">{lowReviewsCount}</p>
              <p className="text-xs text-zinc-500 mt-1">Potential SEO / reputation clients</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 p-5 rounded-2xl glow-card">
              <p className="text-xs text-zinc-400 uppercase font-semibold tracking-wider">Average Rating</p>
              <div className="flex items-baseline gap-1 mt-1.5">
                <span className="text-2xl md:text-3xl font-extrabold text-white">{averageRating}</span>
                <Star className="w-4 h-4 text-yellow-500 fill-yellow-500 inline self-center" />
              </div>
              <p className="text-xs text-zinc-500 mt-1">Across rated businesses</p>
            </div>
          </section>
        )}

        {/* Lead Table and Filters */}
        {totalLeads > 0 && !isLoading && (
          <section className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-xl flex flex-col">
            
            {/* Table Action Toolbar with Checkbox/Tickbox Filters */}
            <div className="p-5 border-b border-zinc-800 flex flex-col xl:flex-row gap-4 justify-between items-start xl:items-center bg-zinc-900/60">
              <div className="flex flex-wrap items-center gap-5 w-full xl:w-auto">
                <div className="relative w-full sm:w-56 shrink-0">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-550 w-4 h-4" />
                  <input
                    type="text"
                    placeholder="Filter by name..."
                    value={filterSearch}
                    onChange={(e) => setFilterSearch(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 bg-zinc-955 border border-zinc-800 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-indigo-550 text-zinc-300 placeholder-zinc-500"
                  />
                </div>

                {/* Checkbox (Tickbox) filters */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-zinc-400 hover:text-white transition-colors">
                    <input
                      type="checkbox"
                      checked={filterNoWebsite}
                      onChange={(e) => setFilterNoWebsite(e.target.checked)}
                      className="w-4.5 h-4.5 rounded border-zinc-800 bg-zinc-950 text-indigo-650 focus:ring-indigo-500/50 cursor-pointer transition-all"
                    />
                    <span className="flex items-center gap-1">
                      <Globe className="w-3.5 h-3.5 text-zinc-500" />
                      Missing Website (Design client)
                    </span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-zinc-400 hover:text-white transition-colors">
                    <input
                      type="checkbox"
                      checked={filterHasPhone}
                      onChange={(e) => setFilterHasPhone(e.target.checked)}
                      className="w-4.5 h-4.5 rounded border-zinc-800 bg-zinc-950 text-indigo-655 focus:ring-indigo-500/50 cursor-pointer transition-all"
                    />
                    <span className="flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-zinc-550" />
                      Has Phone (Ready to Call)
                    </span>
                  </label>

                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-400">
                    <input
                      type="checkbox"
                      id="filterLowReviews"
                      checked={filterLowReviews}
                      onChange={(e) => setFilterLowReviews(e.target.checked)}
                      className="w-4.5 h-4.5 rounded border-zinc-800 bg-zinc-950 text-indigo-655 focus:ring-indigo-500/50 cursor-pointer transition-all"
                    />
                    <label htmlFor="filterLowReviews" className="cursor-pointer select-none flex items-center gap-1 hover:text-white transition-colors">
                      <AlertTriangle className="w-3.5 h-3.5 text-zinc-550" />
                      Low Reviews (&lt;
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={maxReviews}
                      onChange={(e) => setMaxReviews(e.target.value === "" ? 0 : parseInt(e.target.value))}
                      className="w-12 text-center bg-zinc-950 border border-zinc-800 rounded px-1.5 py-0.5 text-xs text-indigo-400 focus:ring-1 focus:ring-indigo-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <span className="select-none text-zinc-450">) (Reputation client)</span>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-400">
                    <input
                      type="checkbox"
                      id="filterLowRating"
                      checked={filterLowRating}
                      onChange={(e) => setFilterLowRating(e.target.checked)}
                      className="w-4.5 h-4.5 rounded border-zinc-800 bg-zinc-950 text-indigo-655 focus:ring-indigo-500/50 cursor-pointer transition-all"
                    />
                    <label htmlFor="filterLowRating" className="cursor-pointer select-none flex items-center gap-1 hover:text-white transition-colors">
                      <Star className="w-3.5 h-3.5 text-zinc-555" />
                      Low Rating (&lt;
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="5"
                      value={maxRating}
                      onChange={(e) => setMaxRating(e.target.value === "" ? 0 : parseFloat(e.target.value))}
                      className="w-12 text-center bg-zinc-950 border border-zinc-800 rounded px-1.5 py-0.5 text-xs text-indigo-400 focus:ring-1 focus:ring-indigo-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <span className="select-none text-zinc-450">★) (Rating rescue)</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between w-full xl:w-auto gap-4 shrink-0 border-t border-zinc-800/60 xl:border-none pt-3 xl:pt-0">
                <span className="text-xs text-zinc-400 font-medium">
                  Showing {filteredLeads.length} of {totalLeads} leads
                </span>

                <button
                  onClick={exportToCSV}
                  disabled={filteredLeads.length === 0}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-700/50 text-white text-sm font-semibold transition-all shadow-md hover:shadow-indigo-600/10"
                >
                  <Download className="w-4 h-4" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            {/* Leads Table Content */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-zinc-955 border-b border-zinc-800 text-xs uppercase text-zinc-400 font-bold tracking-wider">
                    <th className="py-4 px-5 text-center w-12">#</th>
                    <th className="py-4 px-5">Business Name</th>
                    <th className="py-4 px-5">Phone Number</th>
                    <th className="py-4 px-5">Email Address</th>
                    <th className="py-4 px-5 text-center">Website Status</th>
                    <th className="py-4 px-5 text-center">Reviews Count</th>
                    <th className="py-4 px-5 text-center">Rating</th>
                    <th className="py-4 px-5">Location</th>
                    <th className="py-4 px-5 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 text-sm">
                  {filteredLeads.map((lead, index) => (
                    <tr 
                      key={lead.id}
                      className={`hover:bg-zinc-800/30 transition-all ${
                        !lead.hasWebsite ? "bg-emerald-950/5" : ""
                      }`}
                    >
                      {/* Index Number */}
                      <td className="py-4 px-5 text-center text-xs font-mono text-zinc-555 border-r border-zinc-900/60">
                        {index + 1}
                      </td>

                      {/* Name */}
                      <td className="py-4 px-5 font-semibold text-zinc-100 max-w-[200px] truncate">
                        {lead.name}
                      </td>

                      {/* Phone */}
                      <td className="py-4 px-5 font-mono text-xs text-zinc-300 shrink-0">
                        {lead.phone ? (
                          <a href={`tel:${lead.phone}`} className="hover:text-indigo-400 hover:underline flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-zinc-550 shrink-0" />
                            {lead.phone}
                          </a>
                        ) : (
                          <span className="text-zinc-650 italic">No Phone</span>
                        )}
                      </td>

                      {/* Email */}
                      <td className="py-4 px-5 font-mono text-xs text-indigo-300 max-w-[180px] truncate">
                        {lead.email ? (
                          <a href={`mailto:${lead.email}`} className="hover:underline flex items-center gap-1.5" title={lead.email}>
                            {lead.email}
                          </a>
                        ) : (
                          <span className="text-zinc-600 italic">No Email</span>
                        )}
                      </td>

                      {/* Website */}
                      <td className="py-4 px-5 text-center">
                        {lead.hasWebsite ? (
                          <a 
                            href={lead.website!} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-900/30 text-indigo-400 border border-indigo-800/40 text-xs font-semibold hover:bg-indigo-800/30 transition-all"
                          >
                            <CheckCircle className="w-3 h-3 text-indigo-400" />
                            <span>Has Website</span>
                            <ExternalLink className="w-2.5 h-2.5 ml-0.5 opacity-60" />
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-900/30 text-emerald-400 border border-emerald-800/40 text-xs font-semibold">
                            <AlertTriangle className="w-3 h-3 text-emerald-400" />
                            <span>No Website</span>
                          </span>
                        )}
                      </td>

                      {/* Review Count */}
                      <td className="py-4 px-5 text-center font-bold">
                        <span className={`px-2 py-0.5 rounded text-xs ${
                          lead.reviewsCount < maxReviews 
                            ? "bg-amber-955/30 text-amber-400 border border-amber-800/30" 
                            : "text-zinc-300"
                        }`}>
                          {lead.reviewsCount}
                        </span>
                      </td>

                      {/* Rating */}
                      <td className="py-4 px-5 text-center">
                        {lead.rating !== null ? (
                          <span className="inline-flex items-center gap-1 text-zinc-300 font-medium">
                            {lead.rating.toFixed(1)}
                            <Star className="w-3.5 h-3.5 text-yellow-555 fill-yellow-500 shrink-0" />
                          </span>
                        ) : (
                          <span className="text-zinc-600 italic text-xs">None</span>
                        )}
                      </td>

                      {/* Address */}
                      <td className="py-4 px-5 text-zinc-400 text-xs max-w-[200px] truncate">
                        {lead.address || <span className="text-zinc-650 italic">No Address</span>}
                      </td>

                      {/* Actions */}
                      <td className="py-4 px-5 text-center">
                        <div className="flex items-center justify-center gap-3">
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lead.name} ${lead.address || ""}`)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-indigo-400 font-medium transition-all group shrink-0"
                          >
                            <MapPin className="w-3.5 h-3.5 text-zinc-500 group-hover:text-indigo-400 transition-all" />
                            <span>View Map</span>
                          </a>

                          <button
                            onClick={() => handleCopyEmbed(lead)}
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded transition-all shrink-0 ${
                              copiedLeadId === lead.id
                                ? "bg-emerald-950/50 text-emerald-400 border border-emerald-800/50"
                                : "bg-zinc-950 hover:bg-zinc-800 text-zinc-450 hover:text-white border border-zinc-800 hover:border-zinc-700"
                            }`}
                          >
                            {copiedLeadId === lead.id ? (
                              <>
                                <CheckCircle className="w-3.5 h-3.5 text-emerald-450" />
                                <span>Copied!</span>
                              </>
                            ) : (
                              <>
                                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                                <span>Copy HTML</span>
                              </>
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}

                  {filteredLeads.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-zinc-550">
                        No leads match the selected filter criteria. Try adjusting the toggles.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

      </main>

      {/* Settings Modal (Drawer) */}
      {showSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm transition-all">
          <div className="relative w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-2xl space-y-6">
            <button 
              onClick={() => setShowSettings(false)}
              className="absolute top-4 right-4 text-zinc-400 hover:text-white transition-all"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Settings className="w-5 h-5 text-indigo-500" />
                Configure API Settings
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                Keys are saved locally in your browser's storage and never sent to third parties.
              </p>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-zinc-300 uppercase tracking-wider block">
                  Google Places API Key
                </label>
                <input
                  type="password"
                  placeholder="AIzaSy..."
                  value={googleKey}
                  onChange={(e) => setGoogleKey(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl focus:outline-none focus:ring-1 focus:ring-indigo-500 text-zinc-200 placeholder-zinc-700 text-sm font-mono"
                />
                <p className="text-[10px] text-zinc-550">
                  Required to query live Google Maps places directly. Enable the Places API (New) in Google Cloud.
                </p>
              </div>

              <div className="space-y-2 border-t border-zinc-800/80 pt-4">
                <label className="text-xs font-semibold text-zinc-300 uppercase tracking-wider block">
                  Outscraper API Key
                </label>
                <input
                  type="password"
                  placeholder="outscraper_key_..."
                  value={outscraperKey}
                  onChange={(e) => setOutscraperKey(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl focus:outline-none focus:ring-1 focus:ring-indigo-500 text-zinc-200 placeholder-zinc-700 text-sm font-mono"
                />
                <p className="text-[10px] text-zinc-550">
                  Required for Outscraper integration. Fast, handles proxies, and retrieves maps entries in bulk.
                </p>
              </div>
            </div>

            <div className="flex gap-3 justify-end pt-2 border-t border-zinc-800">
              <button
                onClick={() => setShowSettings(false)}
                className="px-4 py-2 rounded-lg bg-zinc-850 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-all text-xs font-semibold border border-zinc-800"
              >
                Cancel
              </button>
              <button
                onClick={saveKeys}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-all text-xs font-semibold hover:shadow-md hover:shadow-indigo-600/15"
              >
                Save Settings
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="mt-auto border-t border-zinc-900 bg-zinc-950/80 py-6 px-6 text-center text-xs text-zinc-500">
        <p>© 2026 LeadFinder AI. Built for direct cold outreach optimization.</p>
      </footer>
    </div>
  );
}
