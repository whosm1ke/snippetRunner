import { describe, it, expect } from 'vitest';
import { isUsableName, unusablePlaceholders } from './placeholderNames';

describe('unusablePlaceholders', () => {
  it('finds names that look like placeholders but are sent to the shell as typed', () => {
    expect(unusablePlaceholders('ping {{my-server}} {{сервер}} {{ api key }} {{host}} {{my-server}}')).toEqual(['my-server', 'сервер', 'api key']);
  });

  it('leaves other uses of double braces alone', () => {
    expect(unusablePlaceholders('docker ps --format "{{.Names}} {{json .}}" {{ok_1}} {{}} {{$x}}')).toEqual([]);
  });

  it('agrees with isUsableName', () => {
    expect(['host', 'HOST_2', '9'].every(isUsableName)).toBe(true);
    expect(['my-server', 'сервер', 'a b', ''].some(isUsableName)).toBe(false);
  });
});
