import React, { useState, useCallback, useMemo } from 'react';
import { Plane, Utensils, Hotel, Sparkles, MapPin, Loader2, Zap, HeartHandshake, XCircle } from 'lucide-react';

/**
 * Helper function for exponential backoff retry logic for API calls.
 * This is crucial for handling potential network transient errors or rate limiting.
 */
const fetchWithRetry = async (url, options, maxRetries = 3) => {
    let lastError = null;
    for (let i = 0; i < maxRetries; i++) {
        try {
            const response = await fetch(url, options);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response;
        } catch (error) {
            lastError = error;
            // Wait for 2^i seconds before retrying
            const delay = Math.pow(2, i) * 1000;
            if (i < maxRetries - 1) {
                console.warn(`Attempt ${i + 1} failed. Retrying in ${delay / 1000}s...`, error.message);
                await new Promise(resolve => setTimeout(resolve, delay));
            }
        }
    }
    console.error("Max retries reached. Failing request.");
    throw lastError;
};

/**
 * Defines the structured JSON schema the Gemini API must return.
 */
const travelSchema = {
    type: "OBJECT",
    properties: {
        popular_spots: {
            type: "ARRAY",
            items: {
                type: "OBJECT",
                properties: {
                    name: { type: "STRING" },
                    short_description: { type: "STRING" },
                    best_time_to_visit: { type: "STRING" }
                },
                propertyOrdering: ["name", "short_description", "best_time_to_visit"]
            }
        },
        local_foods: {
            type: "ARRAY",
            items: {
                type: "OBJECT",
                properties: {
                    dish: { type: "STRING" },
                    why_try: { type: "STRING" },
                    famous_place_to_eat: { type: "STRING" }
                },
                propertyOrdering: ["dish", "why_try", "famous_place_to_eat"]
            }
        },
        activities_sports: {
            type: "ARRAY",
            items: {
                type: "OBJECT",
                properties: {
                    activity: { type: "STRING" },
                    location: { type: "STRING" },
                    short_description: { type: "STRING" }
                },
                propertyOrdering: ["activity", "location", "short_description"]
            }
        },
        places_to_stay: {
            type: "ARRAY",
            items: {
                type: "OBJECT",
                properties: {
                    hotel_name: { type: "STRING" },
                    type: { type: "STRING" },
                    approx_price_per_night: { type: "STRING" },
                    short_review: { type: "STRING" }
                },
                propertyOrdering: ["hotel_name", "type", "approx_price_per_night", "short_review"]
            }
        },
        travel_tips: {
            type: "ARRAY",
            items: {
                type: "OBJECT",
                properties: {
                    tip: { type: "STRING" }
                },
                propertyOrdering: ["tip"]
            }
        }
    },
    propertyOrdering: ["popular_spots", "local_foods", "activities_sports", "places_to_stay", "travel_tips"]
};

// --- Utility Functions and Component Definitions ---

const getDestinationImage = (destination) => {
    if (!destination) return null;
    const cleanDestination = destination.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
    // Using placehold.co for a simple themed placeholder image
    return `https://placehold.co/1200x400/3B82F6/ffffff?text=${encodeURIComponent(destination.toUpperCase())}+%7C+TRAVEL+PLAN`;
};

const colorMap = {
    indigo: { primary: '#4F46E5', light: '#EEF2FF', border: '#A5B4FC' },
    teal: { primary: '#0D9488', light: '#F0FDF4', border: '#4FD1C5' },
    amber: { primary: '#F59E0B', light: '#FFFBEB', border: '#FCD34D' },
    rose: { primary: '#E11D48', light: '#FFF1F2', border: '#FBCFE8' },
    green: { primary: '#10B981', light: '#F0FDF4', border: '#6EE7B7' },
    red: { primary: '#DC2626', light: '#FEE2E2', border: '#FCA5A5' },
};

/**
 * Card component to display an item from any category.
 */
const ItemCard = ({ title, details, icon: Icon, color = 'blue' }) => {
    const theme = colorMap[color] || colorMap.indigo;
    
    // Inline style using CSS variables for dynamic color based on category
    const cardStyle = {
        '--card-primary': theme.primary,
        '--card-light': theme.light,
        '--card-border': theme.border,
    };

    return (
        <div className="item-card" style={cardStyle}>
            <div className="item-card-header">
                {Icon && <Icon className="card-icon" />}
                <h3 className="card-title">{title}</h3>
            </div>
            <ul className="card-details-list">
                {Object.entries(details).map(([key, value]) => {
                    const formattedKey = key.replace(/_/g, ' ');
                    // Skip the main title property
                    if (formattedKey === title.toLowerCase() || formattedKey.includes('name') || formattedKey.includes('hotel')) return null;

                    return (
                        <li key={key}>
                            <strong className="detail-key">{formattedKey}:</strong> {value}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
};

/**
 * Main application component.
 */
export const App = () => {
    const [destination, setDestination] = useState('');
    const [travelData, setTravelData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [lastDestination, setLastDestination] = useState('');

    const apiKey = "AIzaSyCfbNzakqjDfhd3tAHkBtAmBtt-g_2h4tQ"; // API key is provided by the runtime environment

    const systemPrompt = "You are an AI Travel Companion assistant. When the user gives a destination, return comprehensive travel details in valid JSON format only. For each category, ensure you return between 3 and 5 items. The response must strictly adhere to the provided JSON schema. Do not include any introductory or concluding text outside the JSON object.";

    const fetchTravelPlan = useCallback(async (dest) => {
        if (!dest.trim()) {
            setError("Please enter a destination to plan your trip.");
            setTravelData(null);
            return;
        }

        setLoading(true);
        setError(null);
        setTravelData(null);
        setLastDestination(dest.trim());

        const userQuery = `Destination: ${dest.trim()}`;
        const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;

        const payload = {
            contents: [{ parts: [{ text: userQuery }] }],
            systemInstruction: { parts: [{ text: systemPrompt }] },
            generationConfig: {
                responseMimeType: "application/json",
                responseSchema: travelSchema,
            },
        };

        try {
            const response = await fetchWithRetry(apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            const result = await response.json();
            const jsonText = result.candidates?.[0]?.content?.parts?.[0]?.text;

            if (!jsonText) {
                throw new Error("API returned an empty or invalid response structure.");
            }

            // Attempt to parse the JSON string from the model
            const parsedData = JSON.parse(jsonText);
            setTravelData(parsedData);

        } catch (e) {
            console.error("Error fetching or parsing travel data:", e);
            setError("Failed to fetch travel plan. Please check your network or try a different destination.");
        } finally {
            setLoading(false);
        }
    }, [apiKey]);

    const handleSearch = (e) => {
        e.preventDefault();
        fetchTravelPlan(destination);
    };

    const travelSections = useMemo(() => ([
        {
            key: 'popular_spots',
            title: '🏞️ Top Attractions & Famous Spots',
            icon: MapPin,
            color: 'indigo',
            data: travelData?.popular_spots,
            itemTitleKey: 'name'
        },
        {
            key: 'local_foods',
            title: '🍴 Popular Local Foods',
            icon: Utensils,
            color: 'teal',
            data: travelData?.local_foods,
            itemTitleKey: 'dish'
        },
        {
            key: 'activities_sports',
            title: '🎭 Activities & Experiences',
            icon: Zap,
            color: 'amber',
            data: travelData?.activities_sports,
            itemTitleKey: 'activity'
        },
        {
            key: 'places_to_stay',
            title: '🏨 Recommended Places to Stay',
            icon: Hotel,
            color: 'rose',
            data: travelData?.places_to_stay,
            itemTitleKey: 'hotel_name'
        },
        {
            key: 'travel_tips',
            title: '💡 Essential Travel Tips',
            icon: Sparkles,
            color: 'green',
            data: travelData?.travel_tips,
            itemTitleKey: 'tip'
        },
    ]), [travelData]);


    return (
        <div className="app-container">
            <style>
                {`
                @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap');
                
                :root {
                    --color-indigo-700: #4338CA;
                    --color-indigo-600: #4F46E5;
                    --color-indigo-500: #6366F1;
                    --color-gray-50: #F9FAFB;
                    --color-gray-500: #6B7280;
                    --color-gray-700: #374151;
                    --color-red-50: #FEF2F2;
                    --color-red-800: #991B1B;
                    --color-red-300: #FCA5A5;
                    --shadow-base: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1);
                    --shadow-lg: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1);
                    --shadow-xl: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1);
                }

                .app-container {
                    min-height: 100vh;
                    background-color: var(--color-gray-50);
                    font-family: 'Inter', sans-serif;
                    padding: 1rem;
                }
                
                /* Responsive Padding for Desktop */
                @media (min-width: 640px) {
                    .app-container {
                        padding: 2rem;
                    }
                }

                .header-container {
                    text-align: center;
                    margin-bottom: 2.5rem;
                }

                .header-title {
                    font-size: 3rem; /* 48px */
                    font-weight: 800;
                    color: var(--color-indigo-700);
                    line-height: 1.25;
                }
                @media (min-width: 640px) {
                    .header-title {
                        font-size: 3.75rem; /* 60px */
                    }
                }

                .header-subtitle {
                    font-size: 1.25rem; /* 20px */
                    color: var(--color-gray-500);
                    margin-top: 0.5rem;
                }

                .form-card {
                    margin-bottom: 3rem;
                    padding: 1.5rem;
                    background-color: #fff;
                    border-radius: 0.75rem; /* rounded-xl */
                    box-shadow: var(--shadow-xl);
                }

                .label-text {
                    display: block;
                    font-size: 0.875rem; /* text-sm */
                    font-weight: 500;
                    color: var(--color-gray-700);
                    margin-bottom: 0.5rem;
                }

                .input-group {
                    display: flex;
                    gap: 0.75rem; /* space-x-3 */
                }

                .input-field {
                    flex: 1;
                    padding: 0.75rem 1rem;
                    border: 1px solid #D1D5DB; /* border-gray-300 */
                    border-radius: 0.5rem; /* rounded-lg */
                    transition: border-color 150ms, box-shadow 150ms;
                }
                .input-field:focus {
                    outline: none;
                    border-color: var(--color-indigo-500);
                    box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.2); /* ring-indigo-500 */
                }

                .plan-button {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 0.75rem 1.5rem;
                    background-color: var(--color-indigo-600);
                    color: #fff;
                    font-weight: 600;
                    border-radius: 0.5rem;
                    box-shadow: var(--shadow-base);
                    transition: background-color 300ms, transform 300ms;
                    border: none;
                    cursor: pointer;
                }
                .plan-button:hover {
                    background-color: var(--color-indigo-700);
                    transform: scale(1.01);
                }
                .plan-button:disabled {
                    background-color: #A5B4FC; /* disabled-bg-indigo-400 */
                    cursor: not-allowed;
                }
                .plan-button .icon {
                    width: 1.25rem;
                    height: 1.25rem;
                    margin-right: 0.5rem;
                }

                /* Loading State Styles */
                .loader-icon {
                    width: 1.25rem;
                    height: 1.25rem;
                    margin-right: 0.5rem;
                    animation: spin 1s linear infinite;
                }
                @keyframes spin {
                    from { transform: rotate(0deg); }
                    to { transform: rotate(360deg); }
                }

                /* Main Content Area */
                .main-content {
                }

                /* Error Message Styles */
                .error-message {
                    display: flex;
                    align-items: center;
                    padding: 1rem;
                    margin-bottom: 2rem;
                    font-size: 0.875rem;
                    color: var(--color-red-800);
                    border: 1px solid var(--color-red-300);
                    border-radius: 0.5rem;
                    background-color: var(--color-red-50);
                }
                .error-message .icon {
                    width: 1.25rem;
                    height: 1.25rem;
                    margin-right: 0.75rem;
                }
                .error-message .text-bold {
                    font-weight: 600;
                }

                /* Loading Overlay/Card */
                .loading-card {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    padding: 3rem;
                    background-color: #fff;
                    border-radius: 0.75rem;
                    box-shadow: var(--shadow-lg);
                }
                .loading-card .loader-main {
                    width: 2.5rem;
                    height: 2.5rem;
                    color: var(--color-indigo-500);
                    animation: spin 1s linear infinite;
                    margin-bottom: 1rem;
                }
                .loading-card p {
                    font-size: 1.125rem;
                    font-weight: 500;
                    color: var(--color-indigo-600);
                }

                /* Results Header */
                .results-header-container {
                    position: relative;
                    border-radius: 1rem;
                    overflow: hidden;
                    box-shadow: var(--shadow-xl);
                    background-color: #EEF2FF; /* indigo-100 */
                    margin-bottom: 3rem;
                }
                .results-header-container img {
                    width: 100%;
                    height: 12rem; /* h-48 */
                    object-fit: cover;
                    opacity: 0.6;
                }
                .results-header-overlay {
                    position: absolute;
                    inset: 0;
                    background: linear-gradient(to top, rgba(67, 56, 202, 0.7) 0%, transparent 100%);
                }
                .results-header-content {
                    position: absolute;
                    bottom: 0;
                    left: 0;
                    padding: 1.5rem;
                    color: #fff;
                }
                .results-header-content h2 {
                    font-size: 2.25rem; /* text-4xl */
                    font-weight: 800;
                    text-shadow: 2px 2px 4px rgba(0,0,0,0.5);
                }
                @media (min-width: 640px) {
                    .results-header-content h2 {
                        font-size: 3rem; /* sm:text-5xl */
                    }
                }
                .results-header-content p {
                    color: #C7D2FE; /* indigo-100 */
                    margin-top: 0.25rem;
                }

                /* Section Styles */
                .results-sections-group {
                    margin-top: 2.5rem;
                    margin-bottom: 2.5rem;
                }
                .section-header {
                    font-size: 1.875rem; /* text-3xl */
                    font-weight: 700;
                    margin-bottom: 1.5rem;
                    padding-bottom: 0.5rem;
                    display: flex;
                    align-items: center;
                    border-bottom: 2px solid;
                }
                .section-icon-wrapper {
                    padding: 0.5rem;
                    border-radius: 9999px; /* rounded-full */
                    margin-right: 0.75rem;
                }
                .section-grid {
                    display: grid;
                    grid-template-columns: 1fr;
                    gap: 1.5rem;
                }
                @media (min-width: 768px) {
                    .section-grid {
                        grid-template-columns: repeat(2, 1fr);
                    }
                }
                @media (min-width: 1024px) {
                    .section-grid {
                        grid-template-columns: repeat(3, 1fr);
                    }
                }
                
                /* ItemCard Styles */
                .item-card {
                    --card-primary: #4F46E5; /* Default fallback */
                    --card-light: #EEF2FF; /* Default fallback */
                    --card-border: #A5B4FC; /* Default fallback */
                    padding: 1rem;
                    background-color: var(--card-light);
                    border-left: 4px solid var(--card-primary);
                    border-radius: 0.5rem;
                    box-shadow: var(--shadow-base);
                    transition: all 300ms ease;
                    transform: translateY(0);
                }
                .item-card:hover {
                    box-shadow: var(--shadow-lg);
                    transform: translateY(-2px);
                }
                .item-card-header {
                    display: flex;
                    align-items: flex-start;
                    margin-bottom: 0.5rem;
                }
                .card-icon {
                    width: 1.5rem;
                    height: 1.5rem;
                    margin-right: 0.75rem;
                    color: var(--card-primary);
                    flex-shrink: 0;
                }
                .card-title {
                    font-size: 1.125rem;
                    font-weight: 600;
                    color: var(--color-gray-700);
                }
                .card-details-list {
                    list-style-type: disc;
                    list-style-position: inside;
                    padding-left: 0.25rem;
                    margin: 0;
                    font-size: 0.875rem;
                    color: #4B5563; /* gray-600 */
                    line-height: 1.4;
                }
                .card-details-list li {
                    padding-left: 0.25rem;
                    margin-top: 0.25rem;
                }
                .detail-key {
                    text-transform: capitalize;
                    font-weight: 600;
                    color: var(--color-gray-700);
                }

                /* Footer */
                .footer-disclaimer {
                    text-align: center;
                    padding-top: 2rem;
                    border-top: 1px solid #E5E7EB; /* border-gray-200 */
                    margin-top: 2.5rem;
                }
                .footer-disclaimer-content {
                    display: inline-flex;
                    align-items: center;
                    font-size: 0.875rem;
                    color: var(--color-gray-500);
                }
                .footer-disclaimer-content .icon {
                    width: 1rem;
                    height: 1rem;
                    margin-right: 0.5rem;
                    color: #A5B4FC; /* indigo-400 */
                }
                `}
            </style>

            <header className="header-container">
                <h1 className="header-title">
                    AI Travel Companion 🌍
                </h1>
                <p className="header-subtitle">
                    Instant AI-powered itinerary planning for any destination.
                </p>
            </header>

            {/* Input Form */}
            <form onSubmit={handleSearch} className="form-card">
                <label htmlFor="destination-input" className="label-text">
                    Enter your destination (e.g., "Jaipur, India" or "Tokyo, Japan")
                </label>
                <div className="input-group">
                    <input
                        id="destination-input"
                        type="text"
                        placeholder="Where do you want to go?"
                        value={destination}
                        onChange={(e) => setDestination(e.target.value)}
                        className="input-field"
                        required
                        disabled={loading}
                    />
                    <button
                        type="submit"
                        disabled={loading}
                        className="plan-button"
                    >
                        {loading ? (
                            <>
                                <Loader2 className="loader-icon" />
                                Planning...
                            </>
                        ) : (
                            <>
                                <Plane className="icon" />
                                Plan My Trip
                            </>
                        )}
                    </button>
                </div>
            </form>

            {/* Loading / Error / Results Display */}
            <main className="main-content">
                {/* Error Message */}
                {error && (
                    <div className="error-message" role="alert">
                        <XCircle className="icon" />
                        <span className="text-bold">Planning Error:</span> {error}
                    </div>
                )}

                {/* Loading State - Shown while waiting for API */}
                {loading && (
                    <div className="loading-card">
                        <Loader2 className="loader-main" />
                        <p>
                            Generating a custom plan for {lastDestination}... This may take a moment.
                        </p>
                    </div>
                )}

                {/* Results Section */}
                {travelData && !loading && (
                    <div className="results-sections-group">
                        {/* Destination Header with Placeholder Image */}
                        <div className="results-header-container">
                            <img
                                src={getDestinationImage(lastDestination)}
                                alt={`Image for ${lastDestination}`}
                            />
                            <div className="results-header-overlay"></div>
                            <div className="results-header-content">
                                <h2>
                                    Your Trip to {lastDestination}
                                </h2>
                                <p>
                                    AI-powered recommendations ready to explore.
                                </p>
                            </div>
                        </div>

                        {/* Travel Sections Cards */}
                        <div className="space-y-10">
                            {travelSections.map(({ key, title, icon, color, data, itemTitleKey }) => (
                                data && data.length > 0 && (
                                    <section key={key}>
                                        <h3 className="section-header" style={{ color: colorMap[color]?.primary, borderColor: colorMap[color]?.border }}>
                                            <span className="section-icon-wrapper" style={{ backgroundColor: colorMap[color]?.light }}>
                                                {React.createElement(icon, { style: { width: '1.5rem', height: '1.5rem', color: colorMap[color]?.primary } })}
                                            </span>
                                            {title}
                                        </h3>
                                        <div className="section-grid">
                                            {data.map((item, index) => (
                                                <ItemCard
                                                    key={index}
                                                    title={item[itemTitleKey] || `Item ${index + 1}`}
                                                    details={item}
                                                    icon={icon}
                                                    color={color}
                                                />
                                            ))}
                                        </div>
                                    </section>
                                )
                            ))}

                            {/* Footer / Disclaimer */}
                            <div className="footer-disclaimer">
                                <div className="footer-disclaimer-content">
                                    <HeartHandshake className="icon" />
                                    <p>Travel plan generated by Google Gemini. Always verify critical information.</p>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
};

export default App;
