export const INCR_WINDOW_SCRIPT = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
return current
`;

export const TAKE_PAIR_SCRIPT = `
local first = redis.call('INCR', KEYS[1])
if first == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local second = redis.call('INCR', KEYS[2])
if second == 1 then
  redis.call('PEXPIRE', KEYS[2], ARGV[1])
end
if first > tonumber(ARGV[2]) or second > tonumber(ARGV[3]) then
  redis.call('DECR', KEYS[1])
  redis.call('DECR', KEYS[2])
  return 0
end
return 1
`;

export const RESERVE_SMS_SCRIPT = `
local globalCount = redis.call('INCR', KEYS[1])
if globalCount == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[3])
end
local phoneCount = redis.call('INCR', KEYS[2])
if phoneCount == 1 then
  redis.call('PEXPIRE', KEYS[2], ARGV[3])
end
if globalCount > tonumber(ARGV[1]) or phoneCount > tonumber(ARGV[2]) then
  redis.call('DECR', KEYS[1])
  redis.call('DECR', KEYS[2])
  return -1
end
return globalCount
`;

export const CONSUME_OTP_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then
  return 0
end
local digest, attempts = string.match(raw, '^([^|]+)|(%d+)$')
if not digest then
  return 0
end
attempts = tonumber(attempts)
local supplied = ARGV[1]
local diff = 0
if #digest ~= #supplied then
  diff = 1
else
  for i = 1, #digest do
    if string.byte(digest, i) ~= string.byte(supplied, i) then
      diff = diff + 1
    end
  end
end
if diff == 0 then
  redis.call('DEL', KEYS[1])
  return 1
end
attempts = attempts - 1
if attempts <= 0 then
  redis.call('DEL', KEYS[1])
  return 3
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 1 then
  ttl = 1
end
redis.call('SET', KEYS[1], digest .. '|' .. attempts, 'PX', ttl)
return 2
`;
