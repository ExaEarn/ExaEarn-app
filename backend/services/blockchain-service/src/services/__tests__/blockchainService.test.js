const { Contract, ZeroAddress } = require('ethers');
const blockchainService = require('../blockchainService');

const abi = [
  'function balanceOf(address account) view returns (uint256)',
  'function transfer(address recipient, uint256 amount) returns (bool)',
];

describe('blockchain contract method resolution', () => {
  const contract = new Contract(ZeroAddress, abi);

  test('resolves ABI functions by canonical signature', () => {
    const method = blockchainService.resolveContractMethod(contract, 'balanceOf');

    expect(typeof method).toBe('function');
  });

  test.each(['toString', 'constructor', 'then', 'runner', 'notInAbi', '', null])(
    'rejects method names outside the ABI: %s',
    (methodName) => {
      expect(() => blockchainService.resolveContractMethod(contract, methodName))
        .toThrow(/Contract method must be a non-empty ABI function name or signature|Unknown contract method/);
    }
  );

  test('rejects caller-provided ABI and address overrides', () => {
    expect(() => blockchainService.resolveContract('lottery', abi, '0x0000000000000000000000000000000000000001'))
      .toThrow('Caller-provided contract ABI and address are not allowed');
  });

  test.each(['toString', 'constructor', 'then', 'runner', '__proto__', 'balanceOf'])(
    'rejects unapproved names from the method allowlist: %s',
    (methodName) => {
      expect(() => blockchainService.resolveContractMethod(contract, methodName, new Set(['transfer'])))
        .toThrow(/not allowed|Unknown contract method|method must be/);
    }
  );
});
