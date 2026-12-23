import { initiateDownload } from './blob';

describe('initiateDownload', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('defers revoking the object URL until after the click', () => {
    const createObjectURL = jest
      .fn()
      .mockReturnValue('blob:http://localhost/test');
    const revokeObjectURL = jest.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectURL,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectURL,
    });

    const clickSpy = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const blob = new Blob(['cbz']);
    initiateDownload(blob, 'comic.cbz');

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).not.toHaveBeenCalled();

    jest.advanceTimersByTime(499);
    expect(revokeObjectURL).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);

    expect(revokeObjectURL).toHaveBeenCalledWith(
      'blob:http://localhost/test',
    );
  });
});
