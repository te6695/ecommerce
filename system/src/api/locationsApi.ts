import api from "./axios";

export const locationsApi = {
  getZones: async () => {
    const res = await api.get(`/locations/zones/`);
    return res.data;
  },
  createZone: async (zoneData: any) => {
    const res = await api.post(`/locations/zones/`, zoneData);
    return res.data;
  },
  deleteZone: async (id: string) => {
    await api.delete(`/locations/zones/${id}/`);
  },
  checkDeliverability: async (address: string, lat?: number, lng?: number) => {
    const res = await api.post(`/locations/check/`, { address, latitude: lat, longitude: lng });
    return res.data;
  },
  getPublicZones: async () => {
    const res = await api.get(`/locations/public-zones/`);
    return res.data;
  },
  updateZone: async (id: string, data: any) => {
    const res = await api.patch(`/locations/zones/${id}/`, data);
    return res.data;
  },
};