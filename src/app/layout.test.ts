jest.mock('next/font/google', () => ({
  Press_Start_2P: () => ({ variable: '--font-press-start-2p' }),
  Orbitron: () => ({ variable: '--font-orbitron' }),
}));
jest.mock('./globals.css', () => ({}));

import { metadata } from './layout';

describe('layout metadata', () => {
  it('uses the real app title and description', () => {
    expect(metadata.title).toBe('PDF to CBZ Converter');
    expect(metadata.description).toMatch(/convert pdf files into cbz/i);
    expect(metadata.description).not.toMatch(/create next app/i);
  });

  it('provides Open Graph and Twitter metadata', () => {
    expect(metadata.openGraph).toMatchObject({
      title: 'PDF to CBZ Converter',
      type: 'website',
    });
    expect(metadata.twitter).toMatchObject({
      title: 'PDF to CBZ Converter',
    });
  });
});
