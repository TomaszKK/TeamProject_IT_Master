import React, { useRef, useMemo, useState, useEffect, useCallback } from "react";
import { GoogleMap, MarkerF, DirectionsRenderer } from "@react-google-maps/api";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { QrCode, Smartphone } from "lucide-react";
import type { RouteResponseDTO } from "@/types/RoutingTypes";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  route: RouteResponseDTO | null;
};

const DEPOT_LOCATION = { lat: 51.745000, lng: 19.495000, address: "Urząd Celno-Skarbowy (Baza)" };

export const RouteMapModal: React.FC<Props> = ({ isOpen, onClose, route }) => {
  const { t } = useTranslation();
  const mapRef = useRef<google.maps.Map | null>(null);
  const [directionsChunks, setDirectionsChunks] = useState<google.maps.DirectionsResult[]>([]);
  const [showQR, setShowQR] = useState(false);

  const stopsData = useMemo(() => {
    if (!route || !route.stops) return [];
    return route.stops
      .sort((a, b) => a.stopSequence - b.stopSequence)
      .map((stop, index) => {
        const order = stop.order;
        const isPickup = ["ORDER_CREATED", "CALCULATING_ROUTE_RECEIVE", "ROUTE_ASSIGNED_RECEIVE", "IN_TRANSIT_FOR_PACKAGE", "ORDER_RECEIVED_FROM_CUSTOMER", "IN_SORTING_CENTER"].includes(order.status);
        const location = isPickup ? order.pickupLocation : order.deliveryLocation;
        return { 
            id: stop.id, 
            sequence: index + 1, 
            lat: location.latitude, 
            lng: location.longitude, 
            address: location.streetAddress, 
            isCompleted: ["ORDER_RECEIVED_FROM_CUSTOMER", "DELIVERY_COMPLETED", "IN_SORTING_CENTER"].includes(order.status) 
        };
      });
  }, [route]);

  const navigationUrl = useMemo(() => {
    const pendingStops = stopsData.filter(s => !s.isCompleted).slice(0, 9);
    if (pendingStops.length === 0) return "";
    const origin = `${DEPOT_LOCATION.lat},${DEPOT_LOCATION.lng}`;
    const waypoints = pendingStops.map(s => `${s.lat},${s.lng}`).join("|");
    return `https://www.google.com/maps/dir/?api=1&origin=$${origin}&destination=${origin}&waypoints=${encodeURIComponent(waypoints)}&travelmode=driving`;
  }, [stopsData]);

  const fetchDirections = useCallback(async () => {
    if (!isOpen || stopsData.length === 0) return;

    const directionsService = new window.google.maps.DirectionsService();
    const allPoints = [
      { lat: DEPOT_LOCATION.lat, lng: DEPOT_LOCATION.lng },
      ...stopsData.map(s => ({ lat: s.lat, lng: s.lng })),
      { lat: DEPOT_LOCATION.lat, lng: DEPOT_LOCATION.lng }
    ];

    const MAX_WAYPOINTS = 23;
    const promises: Promise<google.maps.DirectionsResult>[] = [];

    for (let i = 0; i < allPoints.length - 1; i += MAX_WAYPOINTS + 1) {
      const origin = allPoints[i];
      const destinationIndex = Math.min(i + MAX_WAYPOINTS + 1, allPoints.length - 1);
      const destination = allPoints[destinationIndex];
      const waypoints = allPoints.slice(i + 1, destinationIndex).map(p => ({ location: p, stopover: true }));

      promises.push(
        new Promise((resolve, reject) => {
          directionsService.route({ origin, destination, waypoints, travelMode: google.maps.TravelMode.DRIVING }, (res, status) => {
            if (status === "OK" && res) resolve(res); else reject(status);
          });
        })
      );
    }

    try {
      const results = await Promise.all(promises);
      setDirectionsChunks(results);
    } catch (e) { console.error("Directions error:", e); }
  }, [isOpen, stopsData]);

  useEffect(() => { fetchDirections(); }, [fetchDirections]);

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="flex h-[85vh] w-11/12 max-w-4xl flex-col overflow-hidden p-0">
        <DialogHeader className="p-4 md:p-6 pb-2">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <DialogTitle className="flex items-center gap-2 text-xl md:text-2xl">
              {t("courier.routeMapTitle", "Mapa Trasy")}
            </DialogTitle>
            {navigationUrl && (
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setShowQR(true)}><QrCode className="w-4 h-4 mr-2" /> QR</Button>
                <Button size="sm" onClick={() => window.open(navigationUrl, "_blank")}><Smartphone className="w-4 h-4 mr-2" /> Nawiguj</Button>
              </div>
            )}
          </div>
          <DialogDescription className="hidden">
              {t("courier.routeMapDescription", "Podgląd trasy kuriera.")}
          </DialogDescription>
        </DialogHeader>

        <div className="relative flex-1">
          {showQR && (
            <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <div className="bg-white p-6 rounded-2xl flex flex-col items-center">
                <img src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(navigationUrl)}`} alt="QR" />
                <Button className="mt-4" onClick={() => setShowQR(false)}>Zamknij</Button>
              </div>
            </div>
          )}

          <GoogleMap mapContainerStyle={{ width: "100%", height: "100%" }} onLoad={(map) => { mapRef.current = map; }}>
            {/* Klucz wymusza odświeżenie trasy po zmianie danych */}
            {directionsChunks.map((chunk, i) => (
              <DirectionsRenderer key={`${i}-${stopsData.length}`} directions={chunk} options={{ suppressMarkers: true, polylineOptions: { strokeColor: "#2563eb", strokeWeight: 5 } }} />
            ))}
            
            {/* Znacznik bazy */}
            <MarkerF 
                position={{ lat: DEPOT_LOCATION.lat, lng: DEPOT_LOCATION.lng }} 
                icon={{ path: google.maps.SymbolPath.CIRCLE, scale: 8, fillColor: "#7802ff", fillOpacity: 1, strokeColor: "#ffffff", strokeWeight: 2 }}
                title={DEPOT_LOCATION.address}
            />

            {/* Znaczniki paczek z dynamicznym kolorem */}
            {stopsData.map(stop => (
              <MarkerF 
                key={stop.id} 
                position={{ lat: stop.lat, lng: stop.lng }} 
                label={{ text: stop.sequence.toString(), color: "white", fontWeight: "bold" }}
                icon={{
                    path: google.maps.SymbolPath.CIRCLE,
                    scale: 12,
                    fillColor: stop.isCompleted ? "#22c55e" : "#ef4444",
                    fillOpacity: 1,
                    strokeColor: "#ffffff",
                    strokeWeight: 2,
                }}
              />
            ))}
          </GoogleMap>
        </div>

        <div className="bg-card flex flex-wrap justify-center gap-6 p-4 text-sm border-t">
          <div className="flex items-center gap-2">
            <div className="h-3 w-3 rounded-full bg-purple-600"></div>
            <span className="font-semibold">{t("courier.depot", "Baza")}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-3 w-3 rounded-full bg-blue-600"></div>
            <span>{t("courier.drivingPath", "Trasa")}</span>
          </div>
          <div className="flex items-center gap-2">
             <div className="h-3 w-3 rounded-full bg-red-500"></div>
            <span>{t("courier.pending", "Do zrobienia")}</span>
          </div>
           <div className="flex items-center gap-2">
             <div className="h-3 w-3 rounded-full bg-green-500"></div>
            <span>{t("courier.completed", "Ukończone")}</span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};