#!/bin/sh
# Fetch OSM data for a bbox (south,west,north,east) from Overpass. Data © OpenStreetMap contributors, ODbL.
B=${1:-40.6665,-73.9015,40.6800,-73.8885}; OUT=${2:-../assets-src/osm/eny.json}
Q="[out:json][timeout:90];(way[\"highway\"]($B);way[\"building\"]($B);node[\"shop\"]($B);node[\"amenity\"]($B);way[\"leisure\"=\"park\"]($B);way[\"railway\"]($B););out body;>;out skel qt;"
curl -s -m 150 -A "TheLongBeat-prototype/1.0" --data-urlencode "data=$Q" https://overpass-api.de/api/interpreter -o "$OUT"
