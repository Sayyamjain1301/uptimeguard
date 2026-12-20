const nodemailer = require('nodemailer');
const Subscriber = require('../models/Subscriber');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const notificationService = require('./notificationService');

const smtpEnabled = () => Boolean(process.env.SMTP_HOST);
const clientUrl = (path) =>
  `${process.env.CLIENT_ORIGIN || 'http://localhost:5173'}${path}`;

const sendMail = (to, subject, text) =>
  nodemailer
    .createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    })
    .sendMail({
      from: process.env.SMTP_FROM || 'UptimeGuard <alerts@uptimeguard.local>',
      to,
      subject,
      text,
    });

const sendConfirmation = (subscriber, pageName) =>
  sendMail(
    subscriber.email,
    `Confirm your subscription to ${pageName} status updates`,
    `Click to confirm you want email updates when ${pageName} has an incident:\n${clientUrl(
      `/subscribe/confirm/${subscriber.confirmToken}`
    )}\n\nIf you did not ask for this, ignore this email.`
  );

// Anyone can call this, so the answer is the same whether or not the address was already known.
const subscribe = async (slug, email) => {
  if (!smtpEnabled())
    throw new ApiError(503, 'Email notifications are not enabled on this server');
  const user = await User.findOne({ statusSlug: slug });
  if (!user) throw new ApiError(404, 'Status page not found');
  const pageName = user.statusTitle || user.name;

  let subscriber = await Subscriber.findOne({
    owner: user._id,
    email: email.toLowerCase(),
  });
  if (subscriber && subscriber.status === 'confirmed') return;
  if (!subscriber) subscriber = await Subscriber.create({ owner: user._id, email });
  await sendConfirmation(subscriber, pageName);
};

const confirm = async (token) => {
  const subscriber = await Subscriber.findOne({ confirmToken: token });
  if (!subscriber) throw new ApiError(404, 'This confirmation link is not valid');
  subscriber.status = 'confirmed';
  await subscriber.save();
  const user = await User.findById(subscriber.owner);
  return { page: user ? user.statusTitle || user.name : '' };
};

const unsubscribe = async (token) => {
  const subscriber = await Subscriber.findOneAndDelete({ unsubscribeToken: token });
  if (!subscriber) throw new ApiError(404, 'This unsubscribe link is not valid');
};

const listForOwner = (ownerId) =>
  Subscriber.find({ owner: ownerId }).sort({ createdAt: -1 }).limit(500);

const removeById = async (id, ownerId) => {
  const subscriber = await Subscriber.findOneAndDelete({ _id: id, owner: ownerId });
  if (!subscriber) throw new ApiError(404, 'Subscriber not found');
};

// Sends one email to every confirmed subscriber. Never throws.
const emailAll = async (ownerId, subject, body) => {
  if (!smtpEnabled()) return 0;
  const subscribers = await Subscriber.find({ owner: ownerId, status: 'confirmed' });
  const results = await Promise.allSettled(
    subscribers.map((s) =>
      sendMail(
        s.email,
        subject,
        `${body}\n\nUnsubscribe: ${clientUrl(`/unsubscribe/${s.unsubscribeToken}`)}`
      )
    )
  );
  results
    .filter((r) => r.status === 'rejected')
    .forEach((r) => logger.error(`Subscriber email failed: ${r.reason.message}`));
  return subscribers.length;
};

// Only services shown on the public page notify subscribers.
const notifyIncident = async (service, event, incident) => {
  if (!service.isPublic) return 0;
  const text = notificationService.buildMessage(service, event, incident);
  return emailAll(service.owner, text, text);
};

const notifyUpdate = async (incident, update) => {
  const service = incident.service;
  if (!service || !service.isPublic) return 0;
  const subject = `${service.name}: ${update.status}`;
  return emailAll(service.owner, subject, `${subject}\n\n${update.message}`);
};

module.exports = {
  smtpEnabled,
  subscribe,
  confirm,
  unsubscribe,
  listForOwner,
  removeById,
  notifyIncident,
  sendMail,
  notifyUpdate,
};
