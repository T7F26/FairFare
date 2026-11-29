import { useState, useEffect,useRef } from "react";
import './StartingPointInput.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

//follow the .env example for this to work, The public token is in our chat
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN;

const GTA_BBOX = [-80.20, 43.25, -78.45, 44.55];;

export default function StartingPointInput({onLocationSelect}){
    const [inputValue, setInputValue] = useState('');
    const [suggestions, setSuggestions] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const debounceTimer = useRef(null);
    const selectedName = useRef(null);

    const handleInputChange = (e) => {
        const value = e.target.value;
        setInputValue(value);
        setError('');
        if(onLocationSelect) onLocationSelect(null);
        selectedName.current = null;
        setSuggestions([]);
        if(value.trim().length < 3){
            setIsLoading(false);
            if(debounceTimer.current) clearTimeout(debounceTimer.current);
        }
    };

    useEffect(()=> {
        if(inputValue===selectedName.current) return;
        if(inputValue.trim().length <3) return;

        let ignore = false;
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
                const [mapboxResult,backendResult] = await Promise.allSettled([
                    fetch(mapboxurl),
                    fetch(backendurl)
                ]);
                if(ignore) return;
                let mapboxSuggestions=[];
                let hadApiError = false;
                let stopSuggestions = [];

                if(mapboxResult.status==='fulfilled' && mapboxResult.value.ok){
                    const mapboxData= await mapboxResult.value.json();
                    mapboxSuggestions=(mapboxData.features || []).map(f => ({
                    id: f.id,
                    name: f.place_name,
                    type: 'address',
                    lat: f.center[1],
                    lon: f.center[0]
                    }));
                }else{
                    hadApiError = true;
                }
                if(backendResult.status==='fulfilled' && backendResult.value.ok){
                    const backendData = await backendResult.value.json();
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
                    hadApiError=true;
                }
                if(ignore) return;
                const combined = [...stopSuggestions, ...mapboxSuggestions];
                if(combined.length>0){
                    setSuggestions(combined);
                }else{
                    setSuggestions([]);
                    if(hadApiError){
                        setError('An error occurred while searching.');
                    }else{
                        setError('Location not found. FairFare only covers the GTA.')
                    }
                }
            }catch(err){
                if(!ignore) setError('An error occurred while searching.');
            }finally{
                if(!ignore) setIsLoading(false);
            }
        }, 400);
        return () => {
            ignore = true;
            clearTimeout(debounceTimer.current);
            setIsLoading(false);
        };
    }, [inputValue]);
    const handleSuggestionClick = (place) => {
        selectedName.current = place.name;
        setInputValue(place.name);
        setSuggestions([]);
        setError('');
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
                        <li key={place.id} onClick={()=>handleSuggestionClick(place)} className="suggestion-item">
                            {place.name}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}