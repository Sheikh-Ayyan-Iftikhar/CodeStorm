import { useEffect, useRef } from 'react';
import L from 'leaflet';
import {
  DEFAULT_MAP_CENTER,
  type EmergencyServiceEntry,
  type IncidentReport,
} from '../types/mehfooz';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function markerColor(severity: IncidentReport['severity']): string {
  if (severity === 'high') return '#C81E1E';
  if (severity === 'medium') return '#B45309';
  return '#0F203D';
}

function createPinIcon(fill: string, label?: string): L.DivIcon {
  const inner = label
    ? `<span style="color:#fff;font-size:10px;font-weight:700;font-family:sans-serif;line-height:1;">${escapeHtml(label)}</span>`
    : `<span style="display:block;width:8px;height:8px;border-radius:9999px;background:#fff;"></span>`;
  return L.divIcon({
    className: 'mehfooz-marker',
    html: `<div style="width:26px;height:26px;border-radius:9999px;background:${fill};border:2px solid #fff;box-shadow:0 3px 8px rgba(9,19,38,0.35);display:flex;align-items:center;justify-content:center;">${inner}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -14],
  });
}

interface SafetyMapViewProps {
  center?: [number, number];
  zoom?: number;
  reports?: IncidentReport[];
  services?: EmergencyServiceEntry[];
  userLocation?: [number, number] | null;
  pickerCoords?: [number, number] | null;
  onPickLocation?: (lat: number, lng: number) => void;
  heightClassName?: string;
}

export function SafetyMapView({
  center = DEFAULT_MAP_CENTER,
  zoom = 13,
  reports = [],
  services = [],
  userLocation = null,
  pickerCoords = null,
  onPickLocation,
  heightClassName = 'h-[440px]',
}: SafetyMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const onPickRef = useRef(onPickLocation);
  onPickRef.current = onPickLocation;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (onPickRef.current) {
        onPickRef.current(
          Number(e.latlng.lat.toFixed(6)),
          Number(e.latlng.lng.toFixed(6)),
        );
      }
    });

    mapRef.current = map;
    layerRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.setView(center, mapRef.current.getZoom(), { animate: true });
  }, [center[0], center[1]]);

  useEffect(() => {
    const group = layerRef.current;
    if (!group) return;
    group.clearLayers();

    if (userLocation) {
      L.marker(userLocation, {
        icon: createPinIcon('#15803D', 'U'),
      })
        .bindPopup(
          `<div style="font-size:12px;"><strong>Your Location</strong><br/><span style="color:#475569;">${userLocation[0].toFixed(4)}, ${userLocation[1].toFixed(4)}</span></div>`,
        )
        .addTo(group);
    }

    if (pickerCoords) {
      L.marker(pickerCoords, {
        icon: createPinIcon('#C81E1E', 'P'),
      })
        .bindPopup(
          `<div style="font-size:12px;"><strong>Selected Incident Pin</strong><br/><span style="color:#475569;">${pickerCoords[0].toFixed(4)}, ${pickerCoords[1].toFixed(4)}</span></div>`,
        )
        .addTo(group);
    }

    for (const svc of services) {
      L.marker([svc.lat, svc.lng], {
        icon: createPinIcon('#1D4ED8', 'H'),
      })
        .bindPopup(
          `<div style="font-size:12px;min-width:160px;">
            <strong style="color:#0F203D;">${escapeHtml(svc.name)}</strong>
            <div style="color:#475569;margin-top:2px;">${escapeHtml(svc.type)} · Demo entry</div>
            <div style="color:#475569;margin-top:2px;">${escapeHtml(svc.address)}</div>
          </div>`,
        )
        .addTo(group);
    }

    for (const rep of reports) {
      if (rep.lat == null || rep.lng == null) continue;
      const color = markerColor(rep.severity);
      L.marker([rep.lat, rep.lng], {
        icon: createPinIcon(color),
      })
        .bindPopup(
          `<div style="font-size:12px;max-width:230px;">
            <strong style="color:#0F203D;display:block;">${escapeHtml(rep.title)}</strong>
            <div style="color:#475569;margin-top:3px;">${escapeHtml(rep.category)} · ${escapeHtml(rep.status)}</div>
            <div style="color:#334155;margin-top:5px;">${escapeHtml(rep.description.slice(0, 140))}</div>
            <div style="color:#64748b;margin-top:5px;">${escapeHtml(rep.area)} · ${escapeHtml(rep.locationText)}</div>
          </div>`,
        )
        .addTo(group);
    }
  }, [reports, services, userLocation, pickerCoords]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClassName} rounded-xl overflow-hidden border border-slate-200 ${
        onPickLocation ? 'cursor-crosshair' : ''
      }`}
      aria-label="Interactive OpenStreetMap safety map"
    />
  );
}
