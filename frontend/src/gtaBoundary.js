const GTA_POLYGON = [
    [-80.00, 43.65], [-80.00, 43.85], [-79.80, 44.15], [-79.55, 44.35], [-79.20, 44.30],
    [-78.60, 44.15], [-78.45, 43.95], [-78.70, 43.85], [-79.00, 43.80], [-79.75, 43.25],
    [-79.85, 43.30], [-79.95, 43.50], [-80.00, 43.65]
];

export function isPointInGTA(lon, lat) {
    let inside = false;
    for (let i = 0, j = GTA_POLYGON.length - 1; i < GTA_POLYGON.length; j = i++) {
        const xi = GTA_POLYGON[i][0], yi = GTA_POLYGON[i][1];
        const xj = GTA_POLYGON[j][0], yj = GTA_POLYGON[j][1];
        const intersect = ((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}
