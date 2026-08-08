import { ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { GlobalExceptionFilter, createErrorResponse, BusinessException } from './global-exception.filter';

describe('GlobalExceptionFilter', () => {
  let filter: GlobalExceptionFilter;
  let originalEnv: string | undefined;

  const mockJson = jest.fn();
  const mockStatus = jest.fn().mockReturnValue({ json: mockJson });
  const mockGetResponse = jest.fn().mockReturnValue({
    status: mockStatus,
  });

  const mockGetRequest = jest.fn().mockReturnValue({
    url: '/test-url',
    headers: {
      'x-request-id': 'test-req-id',
    },
  });

  const mockHttpArgumentsHost = jest.fn().mockReturnValue({
    getResponse: mockGetResponse,
    getRequest: mockGetRequest,
  });

  const mockArgumentsHost = {
    switchToHttp: mockHttpArgumentsHost,
  } as unknown as ArgumentsHost;

  beforeAll(() => {
    originalEnv = process.env.NODE_ENV;
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    filter = new GlobalExceptionFilter();
    // Suppress console.error in tests
    jest.spyOn(filter['logger'], 'error').mockImplementation(() => {});
  });

  describe('catch', () => {
    it('should handle HttpException with string response', () => {
      const exception = new HttpException('Forbidden', HttpStatus.FORBIDDEN);

      filter.catch(exception, mockArgumentsHost);

      expect(mockStatus).toHaveBeenCalledWith(HttpStatus.FORBIDDEN);
      expect(mockJson).toHaveBeenCalledWith({
        statusCode: HttpStatus.FORBIDDEN,
        error: 'Forbidden',
        message: 'Forbidden',
        timestamp: expect.any(String),
        path: '/test-url',
        requestId: 'test-req-id',
      });
    });

    it('should handle HttpException with object response', () => {
      const exceptionResponse = { error: 'Bad Request', message: 'Invalid input' };
      const exception = new HttpException(exceptionResponse, HttpStatus.BAD_REQUEST);

      filter.catch(exception, mockArgumentsHost);

      expect(mockStatus).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
      expect(mockJson).toHaveBeenCalledWith({
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        message: 'Invalid input',
        timestamp: expect.any(String),
        path: '/test-url',
        requestId: 'test-req-id',
      });
    });

    it('should handle HttpException with object response missing message', () => {
      const exceptionResponse = { error: 'Bad Request' };
      const exception = new HttpException(exceptionResponse, HttpStatus.BAD_REQUEST);

      filter.catch(exception, mockArgumentsHost);

      expect(mockStatus).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
      expect(mockJson).toHaveBeenCalledWith({
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        message: 'Bad Request',
        timestamp: expect.any(String),
        path: '/test-url',
        requestId: 'test-req-id',
      });
    });

    it('should handle HttpException with strange response', () => {
      const exception = new HttpException(123 as any, HttpStatus.BAD_REQUEST);

      filter.catch(exception, mockArgumentsHost);

      expect(mockStatus).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
      expect(mockJson).toHaveBeenCalledWith({
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'BAD_REQUEST',
        message: 'An error occurred',
        timestamp: expect.any(String),
        path: '/test-url',
        requestId: 'test-req-id',
      });
    });

    it('should handle Error in development environment', () => {
      process.env.NODE_ENV = 'development';
      const exception = new Error('Test Error');

      filter.catch(exception, mockArgumentsHost);

      expect(mockStatus).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
      expect(mockJson).toHaveBeenCalledWith({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        error: 'Internal Server Error',
        message: 'Test Error',
        timestamp: expect.any(String),
        path: '/test-url',
        requestId: 'test-req-id',
      });
      expect(filter['logger'].error).toHaveBeenCalledWith('Unhandled exception: Test Error', expect.any(String));
    });

    it('should handle Error in production environment', () => {
      process.env.NODE_ENV = 'production';
      const exception = new Error('Test Error');

      filter.catch(exception, mockArgumentsHost);

      expect(mockStatus).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
      expect(mockJson).toHaveBeenCalledWith({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        error: 'Internal Server Error',
        message: 'An unexpected error occurred',
        timestamp: expect.any(String),
        path: '/test-url',
        requestId: 'test-req-id',
      });
      expect(filter['logger'].error).toHaveBeenCalledWith('Unhandled exception: Test Error', expect.any(String));
    });

    it('should handle unknown exceptions', () => {
      const exception = 'Just a string exception';

      filter.catch(exception, mockArgumentsHost);

      expect(mockStatus).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
      expect(mockJson).toHaveBeenCalledWith({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        error: 'Internal Server Error',
        message: 'An unexpected error occurred',
        timestamp: expect.any(String),
        path: '/test-url',
        requestId: 'test-req-id',
      });
      expect(filter['logger'].error).toHaveBeenCalledWith('Unknown exception: "Just a string exception"');
    });

    it('should handle missing requestId in headers', () => {
      const mockGetRequestNoRequestId = jest.fn().mockReturnValue({
        url: '/test-url',
        headers: {},
      });
      const mockHttpHostNoRequestId = jest.fn().mockReturnValue({
        getResponse: mockGetResponse,
        getRequest: mockGetRequestNoRequestId,
      });
      const mockHostNoRequestId = {
        switchToHttp: mockHttpHostNoRequestId,
      } as unknown as ArgumentsHost;

      const exception = new Error('Test Error');
      filter.catch(exception, mockHostNoRequestId);

      expect(mockJson).toHaveBeenCalledWith(expect.objectContaining({
        requestId: undefined,
      }));
    });
  });
});

describe('createErrorResponse', () => {
  it('should create a standard error response', () => {
    const response = createErrorResponse(400, 'Bad Request', 'Invalid data', '/api/test');

    expect(response).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      message: 'Invalid data',
      timestamp: expect.any(String),
      path: '/api/test',
    });
  });

  it('should create a standard error response with default path', () => {
    const response = createErrorResponse(404, 'Not Found', 'Item not found');

    expect(response).toEqual({
      statusCode: 404,
      error: 'Not Found',
      message: 'Item not found',
      timestamp: expect.any(String),
      path: '',
    });
  });
});

describe('BusinessException', () => {
  it('should create a BusinessException with default status code', () => {
    const exception = new BusinessException('Business logic failed');

    expect(exception).toBeInstanceOf(HttpException);
    expect(exception.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(exception.getResponse()).toEqual({
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'BAD_REQUEST',
      message: 'Business logic failed',
    });
  });

  it('should create a BusinessException with custom status code', () => {
    const exception = new BusinessException('Not allowed', HttpStatus.FORBIDDEN);

    expect(exception).toBeInstanceOf(HttpException);
    expect(exception.getStatus()).toBe(HttpStatus.FORBIDDEN);
    expect(exception.getResponse()).toEqual({
      statusCode: HttpStatus.FORBIDDEN,
      error: 'FORBIDDEN',
      message: 'Not allowed',
    });
  });
});
