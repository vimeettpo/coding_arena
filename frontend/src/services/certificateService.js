import api from './api';

const certificateService = {
  mine: () => api.get('/certificates/my').then((r) => r.data),
  verify: (certId) => api.get(`/certificates/verify/${encodeURIComponent(certId)}`).then((r) => r.data),
  downloadPdf: (certId) =>
    api.get(`/certificates/${encodeURIComponent(certId)}/pdf`, { responseType: 'blob' }).then((r) => r.data),
};

export default certificateService;

