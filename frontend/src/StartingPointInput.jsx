import { useState, useEffect,useRef } from "react";
import './StartingPointInput.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

//follow the .env example for this to work, The public token is in our chat
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN;

const GTA_BBOX = [-80.60, 43.40, -78.80, 44.20];

export default function StartingPointInput({onLocationSelect}){
    const [inputValue, setInputValue] = useState('');
    const [suggestions, setSuggestions] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const debounceTimer = useRef(null);

    const handleInputChange = (e) => {
        const value = e.target.value;
        setInputValue(value);
        if(value.trim().length < 3){
            setSuggestions([]);
            setError('');
            if(debounceTimer.current) clearTimeout(debounceTimer.current);
        }
    };

    useEffect(()=> {
        if(inputValue.trim().length <3){
            return;
        }
        if(debounceTimer.current) clearTimeout(debounceTimer.current);

        debounceTimer.current = setTimeout(async() =>{
            setIsLoading(true);
            setError('');
            try{
                const mapboxurl = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(inputValue)}.json?`+
                new URLSearchParams({
                    access_token: MAPBOX_TOKEN,
                    autocomplete: 'true',
                    limit: '5',
                    bbox: GTA_BBOX.join(','),
                });
                const backendurl=`${API_URL}/api/stops/search?q=${encodeURIComponent(inputValue)}`;
                const [mapboxRes,backendRes] = await Promise.all([
                    fetch(mapboxurl),
                    fetch(backendurl)
                ])

                const mapboxData=await mapboxRes.json();
                const mapboxSuggestions=(mapboxData.features || []).map(f => ({
                    id: f.id,
                    name: f.place_name,
                    type: 'address',
                    lat: f.center[1],
                    lon: f.center[0]
                }));
                let stopSuggestions = [];
                if(backendRes.ok){
                    const backendData = await backendRes.json();
                    if(Array.isArray(backendData)){
                        stopSuggestions=backendData.map(s => ({
                        id: s.stop_id,
                        name: s.stop_name,
                        type: 'stop',
                        lat: s.stop_lat,
                        lon: s.stop_lon
                        }));
                    }
                }else{
                    console.warn("Backend stop search failed, continuing with Mapbox only");
                }
                const combined = [...stopSuggestions, ...mapboxSuggestions];
                if(combined.length>0){
                    setSuggestions(combined);
                }else{
                    setSuggestions([]);
                    setError('Location not found. FairFare only covers the GTA.');
                }
            }catch(err){
                console.error('Geocoding error:', err);
                setError('An error occured while searching.');
            }finally{
                setIsLoading(false);
            }
        }, 400);
        return () => clearTimeout(debounceTimer.current);
    }, [inputValue]);
    const handleSuggestionCLick = (place) => {
        setInputValue(place.name);
        setSuggestions([]);
        if(onLocationSelect) onLocationSelect(place);
    };
    return(
        <div className="starting-point-container">
            <label htmlFor="starting-point">Starting Point</label>
            <input id="starting-point" type="text" value={inputValue} onChange={handleInputChange} placeholder="Enter an address or stop name" autoComplete="off"/>
            {isLoading && <p className="status-message">Searching...</p>}
            {error && <p className="message error">X {error}</p>}
            {suggestions.length>0 && (
                <ul className="suggestions-list">
                    {suggestions.map((place)=>(
                        <li key={place.id} onClick={()=>handleSuggestionCLick(place)} className="suggestion-item">
                            {place.name}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}