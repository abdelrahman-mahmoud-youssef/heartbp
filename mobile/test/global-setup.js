// Africa/Cairo observes DST, so scheduler tests cover a real offset change. Workers inherit this.
module.exports = () => {
  process.env.TZ = 'Africa/Cairo';
};
