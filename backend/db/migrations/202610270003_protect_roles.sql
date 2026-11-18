CREATE TRIGGER IF NOT EXISTS profiles_privileged_role_insert_requires_operator
BEFORE INSERT ON profiles
WHEN NEW.role != 'youth' AND trusted_role_change_enabled() != 1
BEGIN
  SELECT RAISE(ABORT, 'Privileged roles require trusted operator provisioning.');
END;

CREATE TRIGGER IF NOT EXISTS profiles_role_change_requires_operator
BEFORE UPDATE OF role ON profiles
WHEN trusted_role_change_enabled() != 1
BEGIN
  SELECT RAISE(ABORT, 'Role changes require trusted operator provisioning.');
END;
