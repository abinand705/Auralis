import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";

export interface GeocodingCityResult {
  id: number;
  name: string;
  admin1?: string;
  country?: string;
  country_code?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export interface WeatherCityAutocompleteProps {
  value: string;
  onChange: (nextValue: string) => void;
  onSelect: (city: GeocodingCityResult) => void;
  placeholder?: string;
  ariaLabel?: string;
}

const DEBOUNCE_MS = 300;
const MIN_QUERY_LEN = 2;

export function WeatherCityAutocomplete({
  value,
  onChange,
  onSelect,
  placeholder = "Search city or town...",
  ariaLabel = "Weather location",
}: WeatherCityAutocompleteProps) {
  const listboxId = useId();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<number | null>(null);
  const skipNextFetchRef = useRef(false);

  const [results, setResults] = useState<GeocodingCityResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  // Close dropdown when clicking outside.
  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  // Cancel any pending debounce/request on unmount.
  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  // Debounced Open-Meteo Geocoding search with AbortController.
  useEffect(() => {
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }

    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }

    const raw = value.trim();
    if (raw.length < MIN_QUERY_LEN) {
      setResults([]);
      setIsLoading(false);
      setHasSearched(false);
      setIsOpen(false);
      setActiveIndex(-1);
      return;
    }

    // Support queries like "Paris, France" by searching the name part and filtering/ranking by qualifier.
    const parts = raw.split(",");
    const searchName = parts[0]?.trim() || raw;
    const qualifier = parts.slice(1).join(",").trim().toLowerCase();

    if (searchName.length < MIN_QUERY_LEN) {
      setResults([]);
      setIsLoading(false);
      setHasSearched(false);
      setIsOpen(false);
      setActiveIndex(-1);
      return;
    }

    debounceRef.current = window.setTimeout(() => {
      const controller = new AbortController();
      abortRef.current = controller;
      setIsLoading(true);

      const url =
        `https://geocoding-api.open-meteo.com/v1/search` +
        `?name=${encodeURIComponent(searchName)}&count=6&language=en&format=json`;

      fetch(url, { signal: controller.signal })
        .then(async (resp) => {
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          return (await resp.json()) as { results?: unknown[] };
        })
        .then((data) => {
          if (controller.signal.aborted) return;
          const mapped: GeocodingCityResult[] = Array.isArray(data?.results)
            ? data.results
                .filter(
                  (item): item is Record<string, unknown> =>
                    Boolean(item) &&
                    typeof item === "object" &&
                    typeof (item as Record<string, unknown>).name === "string" &&
                    typeof (item as Record<string, unknown>).latitude === "number" &&
                    typeof (item as Record<string, unknown>).longitude === "number"
                )
                .map((item, idx) => ({
                  id:
                    typeof item.id === "number"
                      ? item.id
                      : Number(`${Math.round((item.latitude as number) * 1000)}${idx}`),
                  name: (item.name as string).trim(),
                  admin1: typeof item.admin1 === "string" ? item.admin1.trim() : undefined,
                  country: typeof item.country === "string" ? item.country.trim() : undefined,
                  country_code:
                    typeof item.country_code === "string"
                      ? item.country_code.trim().toUpperCase()
                      : undefined,
                  latitude: item.latitude as number,
                  longitude: item.longitude as number,
                  timezone: typeof item.timezone === "string" ? item.timezone.trim() : undefined,
                }))
            : [];

          const filtered = qualifier
            ? mapped.filter((item) => {
                const haystack = [item.admin1, item.country, item.country_code]
                  .filter(Boolean)
                  .join(" ")
                  .toLowerCase();
                return haystack.includes(qualifier);
              })
            : mapped;

          const finalList = (filtered.length > 0 ? filtered : mapped).slice(0, 6);
          setResults(finalList);
          setHasSearched(true);
          setIsOpen(true);
          setActiveIndex(finalList.length > 0 ? 0 : -1);
          setIsLoading(false);
        })
        .catch((err) => {
          if (controller.signal.aborted || err?.name === "AbortError") return;
          setResults([]);
          setHasSearched(true);
          setIsOpen(true);
          setActiveIndex(-1);
          setIsLoading(false);
        });
    }, DEBOUNCE_MS);
  }, [value]);

  const handleChoose = (city: GeocodingCityResult) => {
    skipNextFetchRef.current = true;
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsOpen(false);
    setActiveIndex(-1);
    setIsLoading(false);
    setResults([]);
    setHasSearched(false);
    onSelect(city);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      if (!isOpen && results.length > 0) {
        event.preventDefault();
        setIsOpen(true);
        setActiveIndex(0);
        return;
      }
      if (results.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
      return;
    }

    if (event.key === "ArrowUp") {
      if (!isOpen || results.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
      return;
    }

    if (event.key === "Enter" && isOpen && activeIndex >= 0 && results[activeIndex]) {
      event.preventDefault();
      handleChoose(results[activeIndex]);
      return;
    }

    if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      setActiveIndex(-1);
    }
  };

  return (
    <div ref={wrapperRef} className="city-autocomplete">
      <div className="city-autocomplete-input-wrap">
        <Search
          size={14}
          strokeWidth={2.1}
          className="city-autocomplete-leading"
          aria-hidden="true"
        />
        <input
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-activedescendant={
            isOpen && activeIndex >= 0 && results[activeIndex]
              ? `${listboxId}-opt-${results[activeIndex].id}`
              : undefined
          }
          aria-label={ariaLabel}
          className="settings-input city-autocomplete-input"
          value={value}
          onChange={(e) => {
            skipNextFetchRef.current = false;
            onChange(e.target.value);
          }}
          onFocus={() => {
            if (value.trim().length >= MIN_QUERY_LEN && (results.length > 0 || hasSearched)) {
              setIsOpen(true);
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
        />
        {isLoading && (
          <Loader2
            size={14}
            strokeWidth={2.2}
            className="city-autocomplete-spinner"
            aria-label="Searching towns"
          />
        )}
      </div>

      {isOpen && (
        <ul id={listboxId} role="listbox" className="city-autocomplete-dropdown">
          {results.length === 0 ? (
            <li className="city-autocomplete-empty" role="option" aria-selected={false}>
              No matching towns found
            </li>
          ) : (
            results.map((item, idx) => {
              const isSelected = idx === activeIndex;
              const secondary = [item.admin1, item.country].filter(Boolean).join(", ");
              return (
                <li
                  key={item.id}
                  id={`${listboxId}-opt-${item.id}`}
                  role="option"
                  aria-selected={isSelected}
                  className={`city-autocomplete-option${isSelected ? " is-active" : ""}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseDown={(e) => {
                    // Prevent input blur before click registers.
                    e.preventDefault();
                    handleChoose(item);
                  }}
                >
                  <span className="city-option-meta">
                    <span className="city-option-name">{item.name}</span>
                    {secondary && (
                      <span className="city-option-sub">{secondary}</span>
                    )}
                  </span>
                  {item.country_code && (
                    <span className="city-option-code">{item.country_code}</span>
                  )}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
