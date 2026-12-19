import axios, { AxiosError, AxiosResponse } from 'axios'
import { toast } from 'sonner'
import { API_BASE, getApiBase } from '../constansts'

// Dispatched on a 423 (no open shift); ShiftProvider listens and offers to open one
export const SHIFT_REQUIRED_EVENT = 'shift-required'

// Dispatched after a successful financial write, so the shift bar's figures update without a reload
export const SHIFT_CHANGED_EVENT = 'shift-changed'
const FINANCIAL_WRITE_URL = /^\/?(transactions|costs|reservation-services)(\/|$)|^\/?reservations\/\d+\/check-out$/

// Define error response structure
interface ErrorResponse {
    message?: string
    errors?: Record<string, string[]>
    error?: string
}

const apiClient = axios.create({
    baseURL: API_BASE,
    headers:{
        'Content-Type': 'application/json',
        Accept: 'application/json',
    }
})

// Request interceptor
apiClient.interceptors.request.use((config)=>{
    // The branch can change on the login page, so resolve its server on every request
    config.baseURL = getApiBase()
    apiClient.defaults.baseURL = config.baseURL
    const token = localStorage.getItem('token')
    if(token){
        config.headers.Authorization = `Bearer ${token}`
    }
    return config
})

// Response interceptor for centralized error handling
apiClient.interceptors.response.use(
    (response: AxiosResponse) => {
        const { method, url } = response.config
        if (method && method !== 'get' && url && FINANCIAL_WRITE_URL.test(url.split('?')[0] ?? '')) {
            window.dispatchEvent(new Event(SHIFT_CHANGED_EVENT))
        }
        return response
    },
    async (error: AxiosError<ErrorResponse | Blob>) => {
        const { response, request, message, config } = error

        // Network error (no response received)
        if (!response) {
            toast.error('Network Error', {
                description: 'Unable to connect to the server. Please check your internet connection.'
            })
            return Promise.reject(error)
        }

        const { status, data } = response
        let errorMessage = 'An unexpected error occurred'
        let errorDescription = ''

        // If response is a blob (like Excel export), handle it differently
        if (config?.responseType === 'blob' && data instanceof Blob) {
            // Try to parse error message from blob
            try {
                const errorText = await (data as Blob).text()
                const errorData = JSON.parse(errorText)
                errorMessage = 'Export Error'
                errorDescription = errorData?.message || errorData?.error || 'Failed to export file'
            } catch {
                // If parsing fails, use generic error
                errorMessage = 'Export Error'
                errorDescription = 'Failed to export file'
            }
            
            toast.error(errorMessage, {
                description: errorDescription,
                duration: 5000,
            })
            return Promise.reject(error)
        }

        // Handle different HTTP status codes for JSON responses
        switch (status) {
            case 400:
                errorMessage = 'Bad Request'
                errorDescription = (data as ErrorResponse)?.message || (data as ErrorResponse)?.error || 'Invalid request data'
                break
            
            case 401:
                errorMessage = 'Unauthorized'
                errorDescription = 'Your session has expired. Please log in again.'
                // Clear token and redirect to login
                localStorage.removeItem('token')
                // You can add navigation logic here if needed
                break
            
            case 403:
                errorMessage = 'Forbidden'
                errorDescription = 'You do not have permission to perform this action'
                break
            
            case 404:
                errorMessage = 'Not Found'
                errorDescription = 'The requested resource was not found'
                break
            
            case 422:
                errorMessage = 'Validation Error'
                // Handle Laravel validation errors
                if ((data as ErrorResponse)?.errors) {
                    const validationErrors = Object.values((data as ErrorResponse).errors!).flat()
                    errorDescription = validationErrors.join(', ')
                } else {
                    errorDescription = (data as ErrorResponse)?.message || (data as ErrorResponse)?.error || 'Validation failed'
                }
                break
            
            case 423:
                // No open shift: offer to open one (handled by ShiftProvider)
                toast.error((data as ErrorResponse)?.message || 'يجب فتح وردية أولاً', {
                    duration: 6000,
                    action: {
                        label: 'فتح وردية',
                        onClick: () => window.dispatchEvent(new Event(SHIFT_REQUIRED_EVENT)),
                    },
                })
                return Promise.reject(error)

            case 429:
                errorMessage = 'Too Many Requests'
                errorDescription = 'You have made too many requests. Please try again later.'
                break
            
            case 500:
                errorMessage = 'Server Error'
                errorDescription = 'An internal server error occurred. Please try again later.'
                break
            
            case 502:
                errorMessage = 'Bad Gateway'
                errorDescription = 'The server is temporarily unavailable. Please try again later.'
                break
            
            case 503:
                errorMessage = 'Service Unavailable'
                errorDescription = 'The service is temporarily unavailable. Please try again later.'
                break
            
            default:
                errorMessage = `Error ${status}`
                errorDescription = (data as ErrorResponse)?.message || (data as ErrorResponse)?.error || message || 'An unexpected error occurred'
        }

        // Show error toast
        toast.error(errorMessage, {
            description: errorDescription,
            duration: 5000,
        })

        return Promise.reject(error)
    }
)

export default apiClient