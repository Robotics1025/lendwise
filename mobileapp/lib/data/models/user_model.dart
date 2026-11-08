enum KycStatus { notStarted, uploading, pending, verified, actionRequired }

class UserModel {
  final String id;
  final String fullName;
  final String email;
  final String phoneNumber;
  final String? nin;
  final KycStatus kycStatus;
  final double creditLimit;

  const UserModel({
    required this.id,
    required this.fullName,
    required this.email,
    required this.phoneNumber,
    this.nin,
    this.kycStatus = KycStatus.verified,
    this.creditLimit = 500000.0,
  });

  UserModel copyWith({
    String? id,
    String? fullName,
    String? email,
    String? phoneNumber,
    String? nin,
    KycStatus? kycStatus,
    double? creditLimit,
  }) {
    return UserModel(
      id: id ?? this.id,
      fullName: fullName ?? this.fullName,
      email: email ?? this.email,
      phoneNumber: phoneNumber ?? this.phoneNumber,
      nin: nin ?? this.nin,
      kycStatus: kycStatus ?? this.kycStatus,
      creditLimit: creditLimit ?? this.creditLimit,
    );
  }
}
