import api from '../services/api';

const patientProgressImageApi = {
  upload: async (patientId, formData) => {
    const response = await api.post(`/patients/${patientId}/progress-images`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data'
      }
    });
    return response.data;
  },

  list: async (patientId) => {
    const response = await api.get(`/patients/${patientId}/progress-images`);
    return response.data;
  },

  getSignedUrl: async (patientId, imageId) => {
    const response = await api.get(`/patients/${patientId}/progress-images/${imageId}/signed-url`);
    return response.data;
  },

  update: async (patientId, imageId, data) => {
    const response = await api.put(`/patients/${patientId}/progress-images/${imageId}`, data);
    return response.data;
  },

  delete: async (patientId, imageId) => {
    const response = await api.delete(`/patients/${patientId}/progress-images/${imageId}`);
    return response.data;
  }
};

export default patientProgressImageApi;
