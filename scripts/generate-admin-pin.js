import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

const scrypt = promisify(scryptCallback);
const rl = createInterface({ input: stdin, output: stdout });
try {
  const pin = (await rl.question('Nhap PIN Admin (6-12 chu so): ')).trim();
  if (!/^\\d{6,12}$/.test(pin)) throw new Error('PIN phai gom 6-12 chu so.');
  const salt = randomBytes(16).toString('hex');
  const hash = Buffer.from(await scrypt(pin, salt, 64)).toString('hex');
  console.log('Them hai dong sau vao file .env (giu bi mat):');
  console.log('ADMIN_PIN_SALT='+salt);
  console.log('ADMIN_PIN_HASH='+hash);
} finally {
  rl.close();
}
