import {render, screen, waitFor, cleanup} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {describe,it, expect,vi,beforeEach,afterEach} from 'vitest';
import '@testing-library/jest-dom/vitest';
import StartingPointInput from './StartingPointInput';

const fetchMock = vi.fn();

beforeEach(()=>{
    fetchMock.mockReset();
    vi.stubGlobal('fetch',fetchMock);
});
afterEach(()=>{
    vi.unstubAllGlobals();
    cleanup();
});
describe('StartingPointInput Integration', ()=>{
    it('combines Mapbox addresses and database stops', async() => {
        fetchMock.mockResolvedValueOnce(
            Response.json({
                features: [{id:'mb1', place_name:'123 Main St, Toronto, ON', center:[-79.3,43.6]}]
            })
        );
        fetchMock.mockResolvedValueOnce(
            Response.json([{ stop_id:'s1', stop_name: 'Union Station', stop_lat:43.6, stop_lon: -79.3}])
        );
        const user = userEvent.setup();
        render(<StartingPointInput/>);
        await user.type(screen.getByLabelText(/Starting Point/i), 'test query');
        await waitFor(()=>{
            expect(screen.getByText(/Union Station/i)).toBeInTheDocument();
            expect(screen.getByText(/123 Main St/i)).toBeInTheDocument();
        });
    });
    it('safely handles a backend failure and still shows Mapbox results', async () => {
        fetchMock.mockResolvedValueOnce(
          Response.json({
            features: [{ id: 'mb1', place_name: '456 Queen St, Toronto, ON', center: [-79.3, 43.6] }]
        })
        );
        fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
        const user = userEvent.setup();
        render(<StartingPointInput />);
    
        await user.type(screen.getByLabelText(/Starting Point/i), 'test query');

        await waitFor(() => {
        expect(screen.getByText(/456 Queen St/i)).toBeInTheDocument();
        expect(screen.queryByText(/Union Station/i)).not.toBeInTheDocument();
        });
    });
    it('calls onLocationSelect with the correct data when a suggestion is clicked', async () => {
        fetchMock.mockResolvedValueOnce(Response.json({features: [{id: '1', place_name: 'Union Station', center: [-79.38,43.65]}]}));
        fetchMock.mockResolvedValueOnce(Response.json([]));
        const onLocationSelect = vi.fn();
        const user = userEvent.setup();
        render(<StartingPointInput onLocationSelect={onLocationSelect}/>);
        await user.type(screen.getByLabelText(/Starting Point/i),'Union');
        const suggestion = await screen.findByText(/Union Station/i);
        await user.click(suggestion);

        expect(onLocationSelect).toHaveBeenLastCalledWith(expect.objectContaining({
            name:'Union Station',
            type:'address',
            lat: 43.65,
            lon: -79.38
        }));
        onLocationSelect.mockClear();
        await user.type(screen.getByLabelText(/Starting Point/i), 'extra text');
        expect(onLocationSelect).toHaveBeenCalledWith(null);
    });
    it('does not search if input is under 3 characters', async () => {
        const user = userEvent.setup();
        render(<StartingPointInput/>);
        await user.type(screen.getByLabelText(/Starting Point/i), 'Un');
        await new Promise(r => setTimeout(r,500));
        expect(fetchMock).not.toHaveBeenCalled();

    })
        it('does not trigger a new search when a suggestion is clicked', async () => {
        fetchMock.mockResolvedValueOnce(Response.json({features: [{id: '1', place_name: 'Union Station', center: [-79.38, 43.65]}]}));
        fetchMock.mockResolvedValueOnce(Response.json([]));
        
        const user = userEvent.setup();
        render(<StartingPointInput />);
        
        await user.type(screen.getByLabelText(/Starting Point/i), 'Union');
        const suggestion = await screen.findByText(/Union Station/i);
        
        expect(fetchMock).toHaveBeenCalledTimes(2);
        
        await user.click(suggestion);

        await new Promise(r => setTimeout(r, 500));
        
        expect(fetchMock).toHaveBeenCalledTimes(2); 
    });

    it('debounces rapid typing into a single API request', async () => {
        fetchMock.mockResolvedValueOnce(Response.json({features: []}));
        fetchMock.mockResolvedValueOnce(Response.json([]));
        
        const user = userEvent.setup();
        render(<StartingPointInput />);
        
        const input = screen.getByLabelText(/Starting Point/i);
        
        await user.type(input, 'U');
        await user.type(input, 'n');
        await user.type(input, 'i');
        await user.type(input, 'o');
        await user.type(input, 'n');

        await waitFor(() => {
            expect(fetchMock).toHaveBeenCalledTimes(2);
        });
    });

    it('shows the loading state while fetching and clears it afterwards', async () => {
        const pendingPromise = Promise.withResolvers();
        
        fetchMock.mockReturnValueOnce(pendingPromise.promise); 
        fetchMock.mockResolvedValueOnce(Response.json([]));    

        const user = userEvent.setup();
        render(<StartingPointInput />);
        
        await user.type(screen.getByLabelText(/Starting Point/i), 'Union');
        
        await waitFor(() => {
            expect(screen.getByText(/Searching.../i)).toBeInTheDocument();
        });
        
        pendingPromise.resolve(Response.json({features: []}));

        await waitFor(() => {
            expect(screen.queryByText(/Searching.../i)).not.toBeInTheDocument();
        });
    });
});

describe('Error Handling and Validation', ()=>{
    it('handles one source failing while the other succeeds', async () =>{
        fetchMock.mockRejectedValueOnce(new TypeError('Network error'));
        fetchMock.mockResolvedValueOnce(Response.json([{stop_id: 's1', stop_name: 'Union Station', stop_lat:43.6, stop_lon: -79.3}]));
        const user = userEvent.setup();
        render(<StartingPointInput/>);
        await user.type(screen.getByLabelText(/Starting Point/i), 'Union');

        await waitFor(()=>{
            expect(screen.getByText(/Union Station/i)).toBeInTheDocument();
        });
    })
    it('displays an error if Mapbox returns a bad status', async() => {
        fetchMock.mockResolvedValueOnce(new Response(null,{status: 401}));
        fetchMock.mockResolvedValueOnce(Response.json([]));
        const user = userEvent.setup();
        render(<StartingPointInput/>);
        await user.type(screen.getByLabelText(/Starting Point/i),'Union');
        await waitFor(()=>{
            expect(screen.getByText(/An error occurred while searching./i)).toBeInTheDocument();
        });
    });
    it('displays a generic error message if the API request fails', async () =>{
        fetchMock.mockRejectedValueOnce(new TypeError('Network error'));
        fetchMock.mockRejectedValueOnce(new TypeError('Network error'));
        const user = userEvent.setup();
        render(<StartingPointInput/>);
        
        await user.type(screen.getByLabelText(/Starting Point/i), 'Union Station');
        await waitFor(()=>{
            expect(screen.getByText(/X An error occurred while searching./i)).toBeInTheDocument();
        });
    });
    it('displays the specific out-of-bounds message when a location is found but outside the GTA', async()=>{
        fetchMock.mockResolvedValueOnce(Response.json({
            features:[{id:'1', place_name:'Guelph,ON', center:[-80.25,43.55]}]
        }));
        fetchMock.mockResolvedValueOnce(Response.json([]));
        const user = userEvent.setup();
        render(<StartingPointInput/>);
        await user.type(screen.getByLabelText(/Starting Point/i),'Guelph');
        await waitFor(()=>{
            expect(screen.getByText(/Location is outside the GTA. FairFare only covers the GTA/i)).toBeInTheDocument();
        });
    });
    it('displays the not-found message if no locations exist at all', async () =>{
        fetchMock.mockResolvedValueOnce(Response.json({features:[]}));
        fetchMock.mockResolvedValueOnce(Response.json([]));
        const user = userEvent.setup();
        render(<StartingPointInput/>);
        await user.type(screen.getByLabelText(/Starting Point/i), 'asdfghjkl');
        await waitFor(()=>{
            expect(screen.getByText(/Location not found./i)).toBeInTheDocument();
        });
    });
    it('shows outside GTA error if Mapbox top result is outside, even if a GTA stop matches', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({
        features: [{ id: 'mb1', place_name: 'Ottawa, ON', center: [-75.69, 45.42] }]
    }));
    fetchMock.mockResolvedValueOnce(Response.json([
        { stop_id: 's1', stop_name: 'Ottawa Street Stop', stop_lat: 43.6, stop_lon: -79.3 }
    ]));
    const user = userEvent.setup();
    render(<StartingPointInput/>);
    await user.type(screen.getByLabelText(/Starting Point/i), 'Ottawa');
    await waitFor(()=>{
        expect(screen.getByText(/Location is outside the GTA/i)).toBeInTheDocument();
        expect(screen.getByText(/Ottawa Street Stop/i)).toBeInTheDocument();
    });
  });
  it('filters out outside stops and addresses while keeping inside ones', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({
        features: [{ id: 'mb1', place_name: 'Guelph, ON', center: [-80.25, 43.55] },
                {id:'mb2', place_name: '123 Main St, Toronto, ON', center:[-79.38,43.65]}
        ]
    }));
    fetchMock.mockResolvedValueOnce(Response.json([
        { stop_id: 's1', stop_name: 'Union Station', stop_lat: 43.6, stop_lon: -79.3 },
        {stop_id:'s2', stop_name: 'Guelph Central Station', stop_lat: 43.54, stop_lon: -80.25}
    ]));
    const user = userEvent.setup();
    render(<StartingPointInput/>);
    await user.type(screen.getByLabelText(/Starting Point/i), 'test');
    await waitFor(()=>{
        expect(screen.getByText(/123 Main St/i)).toBeInTheDocument();
        expect(screen.getByText(/Union Station/i)).toBeInTheDocument();
        expect(screen.queryByText(/Guelph/i)).not.toBeInTheDocument();
    });
  });
});