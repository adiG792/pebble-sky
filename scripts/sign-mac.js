// Signs the Mac app with the certificate that scripts/mac-signature.js put in
// the keychain. Without one it's an ad hoc signature, as electron-builder does it.
const { sign } = require("app-builder-lib/out/codeSign/macCodeSign");
const signing = (options, identity = process.env.MAC_SIGNING_IDENTITY) => {
  if (!identity) return options;
  const { optionsForFile } = options;
  return {
    ...options,
    identity,
    // It's self-made, so there's nothing for Apple's time server to confirm.
    optionsForFile: (file) => ({
      ...optionsForFile?.(file),
      timestamp: "none",
    }),
  };
};
module.exports = (options) => sign(signing(options));
module.exports.signing = signing;
