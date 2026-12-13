const {
  createTransferInstruction,
  decodeTransferInstruction,
} = require('@solana/spl-token');
const { PublicKey } = require('@solana/web3.js');

describe('Solana bigint serialization', () => {
  test('preserves u64 transfer instruction bytes and round-trips the amount', () => {
    const amount = 0x0807060504030201n;
    const key = new PublicKey('11111111111111111111111111111111');
    const instruction = createTransferInstruction(key, key, key, amount);

    expect([...instruction.data.subarray(1)]).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(decodeTransferInstruction(instruction).data.amount).toBe(amount);
  });
});
