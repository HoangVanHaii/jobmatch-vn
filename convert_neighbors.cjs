const fs = require('fs');

const geo = JSON.parse(fs.readFileSync('neighbors_geo.json', 'utf8'));

// Find Vietnam from natural earth
const vnFeature = geo.features.find(f => f.properties.NAME === 'Vietnam');
const laosFeature = geo.features.find(f => f.properties.NAME === 'Laos');
const cambodiaFeature = geo.features.find(f => f.properties.NAME === 'Cambodia');
const chinaFeature = geo.features.find(f => f.properties.NAME === 'China');
const thaiFeature = geo.features.find(f => f.properties.NAME === 'Thailand');

console.log('Vietnam geom type:', vnFeature.geometry.type);
console.log('Laos geom type:', laosFeature.geometry.type);
console.log('Cambodia geom type:', cambodiaFeature.geometry.type);
console.log('China geom type:', chinaFeature.geometry.type);

// Let's test projection parameters:
// Hanoi in natural earth: lon 105.85, lat 21.03 -> SVG (182, 135)
// HCM in natural earth: lon 106.63, lat 10.82 -> SVG (236, 684)
// Da Nang in natural earth: lon 108.20, lat 16.05 -> SVG (309, 403)
// Let's find best linear fit (scaleX, scaleY, lon0, lat0)
// x = (lon - lon0) * scaleX
// y = (lat0 - lat) * scaleY

const lon0 = 102.4893;
const lat0 = 23.538;
const scaleX = 54.0886;
const scaleY = 53.795;

function project(lon, lat) {
  const x = (lon - lon0) * scaleX;
  const y = (lat0 - lat) * scaleY;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

function ringToPath(ring, clipBox) {
  // clip points roughly to bounding box to keep SVG path lightweight
  // clipBox: { minX, maxX, minY, maxY }
  let points = [];
  for (const [lon, lat] of ring) {
    const [x, y] = project(lon, lat);
    points.push([x, y]);
  }
  if (points.length < 3) return '';
  return 'M ' + points.map(p => p[0] + ',' + p[1]).join(' L ') + ' Z';
}

function geomToSvg(geometry, clipBox) {
  let paths = [];
  if (geometry.type === 'Polygon') {
    paths.push(ringToPath(geometry.coordinates[0], clipBox));
  } else if (geometry.type === 'MultiPolygon') {
    for (const poly of geometry.coordinates) {
      paths.push(ringToPath(poly[0], clipBox));
    }
  }
  return paths.filter(Boolean).join(' ');
}

// Convert Laos, Cambodia, Thailand, China
// Clip bounds: we only care about regions visible near Vietnam:
// lon from 95 to 115, lat from 5 to 26
const clip = { minLon: 96, maxLon: 114, minLat: 6, maxLat: 26 };

function filterGeometry(geom) {
  if (geom.type === 'Polygon') {
    const inBounds = geom.coordinates[0].some(([lon, lat]) => lon >= clip.minLon && lon <= clip.maxLon && lat >= clip.minLat && lat <= clip.maxLat);
    return inBounds ? geom : null;
  } else if (geom.type === 'MultiPolygon') {
    const polys = geom.coordinates.filter(poly => poly[0].some(([lon, lat]) => lon >= clip.minLon && lon <= clip.maxLon && lat >= clip.minLat && lat <= clip.maxLat));
    if (polys.length === 0) return null;
    return { type: 'MultiPolygon', coordinates: polys };
  }
  return null;
}

const laosPath = geomToSvg(filterGeometry(laosFeature.geometry));
const cambodiaPath = geomToSvg(filterGeometry(cambodiaFeature.geometry));
const thaiPath = geomToSvg(filterGeometry(thaiFeature.geometry));
const chinaPath = geomToSvg(filterGeometry(chinaFeature.geometry));

console.log('Laos path length:', laosPath.length);
console.log('Cambodia path length:', cambodiaPath.length);
console.log('Thailand path length:', thaiPath.length);
console.log('China path length:', chinaPath.length);

fs.writeFileSync('converted_neighbors.json', JSON.stringify({
  laos: laosPath,
  cambodia: cambodiaPath,
  thailand: thaiPath,
  china: chinaPath
}, null, 2));
console.log('Saved converted_neighbors.json');

