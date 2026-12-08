export const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue.path.join(".");
    return res
      .status(422)
      .json({ detail: field ? `${field}: ${issue.message}` : issue.message });
  }
  req.body = result.data; // cleaned values (trimmed and so on)
  next();
};