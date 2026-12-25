jest.mock('../CheckInSent', () => jest.requireActual('../CheckInSent_m7'));
require('./checkInKept.test');
