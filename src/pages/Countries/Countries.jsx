
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, ArrowRight, ChevronDown } from "lucide-react";
import API_BASE_URL from "../../config/api";


const API_URL = `${API_BASE_URL}/api/countries`;

// Automatically load every image from src/assets/countries/
const countryImageFiles = import.meta.glob(
  "../../assets/countries/*.{png,jpg,jpeg,webp}",
  {
    eager: true,
    import: "default",
  }
);

// Create a lookup using the image filename without its extension.
const countryImages = {};

Object.entries(countryImageFiles).forEach(([path, imageUrl]) => {
  const filename = path.split("/").pop();
  const key = filename.replace(/\.[^.]+$/, "").toLowerCase();

  countryImages[key] = imageUrl;
});

const IMAGE_ALIASES = {
  america: "usa",
  united_states: "usa",
  united_states_of_america: "usa",
  united_kingdom: "uk",
  great_britain: "uk",
  newzealand: "new_zealand",
};

function getCountryImage(country) {
  const imageValue = String(country.image || "").trim();

  // Support external image URLs too.
  if (/^https?:\/\//i.test(imageValue)) {
    return imageValue;
  }

  // The database may contain "australia.jpg" or a full asset path.
  const filename = imageValue.split(/[\\/]/).pop() || "";
  const imageKey = filename.replace(/\.[^.]+$/, "").toLowerCase();

  if (imageKey && countryImages[imageKey]) {
    return countryImages[imageKey];
  }

  // If no image filename was saved, match using the country name.
  const nameKey = String(country.name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");

  const finalKey = IMAGE_ALIASES[nameKey] || nameKey;

  return countryImages[finalKey] || "";
}

const REGION_STYLES = [
  {
    label: "Asia Pacific",
    bg: "#D1F0E4",
    border: "#A8DFC4",
    titleColor: "#0D5C3A",
    subColor: "#3A8F68",
  },
  {
    label: "Europe",
    bg: "#DBE9FB",
    border: "#B3CFF5",
    titleColor: "#1A3F7A",
    subColor: "#3A6DB5",
  },
  {
    label: "North America",
    bg: "#FEF3D7",
    border: "#F9DFA0",
    titleColor: "#7A4A0A",
    subColor: "#B5730F",
  },
];

function getTuitionText(country) {
  // Support older records that already contain a tuition display string.
  if (country.tuition) {
    return country.tuition;
  }

  const currency = country.tuitionCurrency || "";
  const min = Number(country.tuitionMin || 0);
  const max = Number(country.tuitionMax || 0);

  if (!min && !max) {
    return "Contact for tuition details";
  }

  return `${currency} ${min.toLocaleString()} - ${max.toLocaleString()}`;
}

export default function Countries() {
  const navigate = useNavigate();

  const [countries, setCountries] = useState([]);
  const [search, setSearch] = useState("");
  const [region, setRegion] = useState("All Regions");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadCountries() {
      try {
        setLoading(true);
        setError("");

        const response = await fetch(API_URL);
        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.message || "Could not load countries."
          );
        }

        if (!cancelled) {
          setCountries(data.countries || []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err.message || "Could not connect to the server."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadCountries();

    return () => {
      cancelled = true;
    };
  }, []);

  // Only active countries are returned by the public API.
  const filtered = useMemo(() => {
    return countries.filter((country) => {
      const term = search.trim().toLowerCase();

      const searchableText = [
        country.name,
        country.code,
        country.region,
        country.description,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesSearch = searchableText.includes(term);

      const matchesRegion =
        region === "All Regions" ||
        country.region === region;

      return matchesSearch && matchesRegion;
    });
  }, [countries, search, region]);

  return (
    <div
      style={{ backgroundColor: "#F0F7F4" }}
      className="min-h-screen pb-12"
    >
      <div className="mx-auto max-w-5xl px-6 py-8">

        {/* PAGE HEADER */}

        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              Explore destinations
            </h1>

            <p className="mt-1 text-sm text-gray-500">
              Find the perfect country for your education and career journey.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">

            {/* SEARCH */}

            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              />

              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search countries..."
                className="w-48 rounded-lg border border-gray-200 bg-white py-2 pl-8 pr-3 text-sm outline-none focus:border-green-400"
              />
            </div>

            {/* REGION FILTER */}

            <div className="relative flex items-center">
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="cursor-pointer appearance-none rounded-lg border border-gray-200 bg-white py-2 pl-3 pr-8 text-sm outline-none focus:border-green-400"
              >
                <option value="All Regions">All Regions</option>

                {[...new Set(countries.map((c) => c.region))]
                  .filter(Boolean)
                  .sort()
                  .map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
              </select>

              <ChevronDown
                size={14}
                className="pointer-events-none absolute right-2.5 text-gray-400"
              />
            </div>
          </div>
        </div>

        {/* REGION CARDS */}

        <div className="mb-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {REGION_STYLES.map((item) => {
            const count = countries.filter(
              (country) => country.region === item.label
            ).length;

            return (
              <button
                key={item.label}
                type="button"
                onClick={() =>
                  setRegion((current) =>
                    current === item.label
                      ? "All Regions"
                      : item.label
                  )
                }
                className="rounded-2xl p-5 text-left transition hover:opacity-90"
                style={{
                  backgroundColor: item.bg,
                  border: `1px solid ${item.border}`,
                }}
              >
                <div
                  className="mb-1 text-lg font-bold"
                  style={{ color: item.titleColor }}
                >
                  {item.label}
                </div>

                <div
                  className="mb-8 text-sm"
                  style={{ color: item.subColor }}
                >
                  {count} destinations
                </div>

                <div
                  className="flex justify-end"
                  style={{ color: item.subColor }}
                >
                  <ArrowRight size={16} />
                </div>
              </button>
            );
          })}
        </div>

        {/* LOADING */}

        {loading && (
          <p className="py-12 text-center text-sm text-gray-500">
            Loading countries...
          </p>
        )}

        {/* ERROR */}

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {/* COUNTRY CARDS */}

        {!loading && !error && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">

            {filtered.map((country) => {
              const imageUrl = getCountryImage(country);

              return (
                <article
                  key={country.id}
                  className="group overflow-hidden rounded-2xl border border-gray-100 bg-white transition-all duration-200 hover:shadow-lg"
                >
                  {/* COUNTRY IMAGE */}

                  <div className="relative flex h-40 items-center justify-center overflow-hidden bg-emerald-50">

                    {/* Fallback behind the image */}
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-5xl">
                      {country.flag || country.code || "🌍"}

                      <span className="mt-2 text-sm font-medium text-gray-500">
                        {country.name}
                      </span>
                    </div>

                    {imageUrl && (
                      <img
                        src={imageUrl}
                        alt={`${country.name} destination`}
                        loading="lazy"
                        className="relative z-10 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        onError={(event) => {
                          event.currentTarget.style.display = "none";
                        }}
                      />
                    )}
                  </div>

                  {/* COUNTRY DETAILS */}

                  <div className="p-3">
                    <div className="mb-1 flex items-baseline gap-1.5">
                      <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">
                        {country.code}
                      </span>

                      <span className="text-base font-bold text-gray-900">
                        {country.name}
                      </span>
                    </div>

                    <p className="mb-2 text-xs leading-relaxed text-gray-500">
                      Tuition: {getTuitionText(country)}
                    </p>

                    <div className="mb-1.5 flex flex-wrap gap-1">
                      {(country.tags || []).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-600"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>

                    <div className="mb-3 text-xs text-gray-500">
                      {Number(country.approval || 0)}%
                      <span className="text-gray-400">
                        {" "}Approval
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/visas?country=${encodeURIComponent(country.name)}`
                        )
                      }
                      className="flex items-center gap-1 text-sm font-semibold transition-colors hover:opacity-80"
                      style={{ color: "#0D5C3A" }}
                    >
                      Explore
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </article>
              );
            })}

            {/* NO RESULTS */}

            {filtered.length === 0 && (
              <div className="col-span-full py-16 text-center text-sm text-gray-400">
                No countries found matching "{search}".
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
